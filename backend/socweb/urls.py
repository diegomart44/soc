from django.contrib import admin
from django.urls import path, include
from rest_framework.routers import DefaultRouter

from core import views as web
from core.api import (
    EventViewSet, AuditViewSet,
    csrf_view, api_login, api_logout, me_view,
    lookups_view, set_jira_base_url,
    users_view,
)

router = DefaultRouter()
router.register(r"events", EventViewSet, basename="events")
router.register(r"audit", AuditViewSet, basename="audit")

urlpatterns = [
    path("admin/", admin.site.urls),

    # WEB
    path("", web.dashboard, name="home"),
    path("dashboard/", web.dashboard, name="dashboard"),
    path("bitacora/", web.bitacora, name="bitacora"),
    path("eventos/nuevo/", web.event_new, name="event_new"),
    path("eventos/<int:pk>/", web.event_detail, name="event_detail"),
    path("eventos/<int:pk>/estado/", web.event_quick_estado, name="event_quick_estado"),
    path("eventos/<int:pk>/editar/", web.event_edit, name="event_edit"),
    path("eventos/<int:pk>/auditoria/", web.event_audit, name="event_audit"),
    path("auditoria/", web.audit_global, name="audit_global"),
    path("export/excel/", web.export_excel, name="export_excel"),
    path("export/pdf/", web.export_pdf, name="export_pdf"),
    path("login/", web.login_view, name="login"),
    path("logout/", web.logout_view, name="logout"),

    # API AUTH
    path("api/auth/csrf/", csrf_view, name="api_csrf"),
    path("api/auth/login/", api_login, name="api_login"),
    path("api/auth/logout/", api_logout, name="api_logout"),
    path("api/me/", me_view, name="api_me"),

    # Lookups / Settings
    path("api/lookups/", lookups_view, name="api_lookups"),
    path("api/users/", users_view, name="api_users"),
    path("api/settings/jira/", set_jira_base_url, name="api_set_jira"),

    # REST
    path("api/", include(router.urls)),
]
