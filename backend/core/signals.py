from django.contrib.auth.signals import user_logged_in, user_logged_out, user_login_failed
from django.dispatch import receiver
from django.utils import timezone

from .models import AuthLog


def _ip_from_request(request):
    if not request:
        return None
    xff = request.META.get("HTTP_X_FORWARDED_FOR")
    if xff:
        return xff.split(",")[0].strip()
    return request.META.get("REMOTE_ADDR")


def _ua_from_request(request):
    if not request:
        return ""
    return request.META.get("HTTP_USER_AGENT", "")[:2000]


@receiver(user_logged_in)
def log_login_success(sender, request, user, **kwargs):
    AuthLog.objects.create(
        action="LOGIN_SUCCESS",
        username=user.username,
        user=user,
        ip=_ip_from_request(request),
        user_agent=_ua_from_request(request),
        path=getattr(request, "path", "")[:255],
    )


@receiver(user_logged_out)
def log_logout(sender, request, user, **kwargs):
    AuthLog.objects.create(
        action="LOGOUT",
        username=getattr(user, "username", "") or "",
        user=user if getattr(user, "is_authenticated", False) else None,
        ip=_ip_from_request(request),
        user_agent=_ua_from_request(request),
        path=getattr(request, "path", "")[:255],
    )


@receiver(user_login_failed)
def log_login_failed(sender, credentials, request, **kwargs):
    AuthLog.objects.create(
        action="LOGIN_FAIL",
        username=(credentials or {}).get("username", "") or "",
        user=None,
        ip=_ip_from_request(request),
        user_agent=_ua_from_request(request),
        path=getattr(request, "path", "")[:255],
        extra={"credentials_keys": list((credentials or {}).keys())},
    )
