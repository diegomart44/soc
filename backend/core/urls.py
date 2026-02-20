from django.urls import path, include
from rest_framework.routers import DefaultRouter
from . import api

router = DefaultRouter()
router.register(r"events", api.EventViewSet, basename="events")
router.register(r"audit", api.AuditViewSet, basename="audit")

urlpatterns = [
    path("api/auth/csrf/", api.csrf_view, name="api_csrf"),
    path("api/auth/login/", api.api_login, name="api_login"),
    path("api/auth/logout/", api.api_logout, name="api_logout"),
    path("api/me/", api.me_view, name="api_me"),

    path("api/users/", api.users_view, name="api_users"),

    path("api/lookups/", api.lookups_view, name="api_lookups"),
    path("api/settings/jira/", api.set_jira_base_url, name="api_set_jira"),

    path("api/", include(router.urls)),
]
