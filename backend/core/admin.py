from django.contrib import admin
from .models import Event, EventAudit, Lookup, AppSetting

@admin.register(Event)
class EventAdmin(admin.ModelAdmin):
    list_display = ("codigo", "fecha", "tipo", "severidad", "estado", "created_at")
    search_fields = ("codigo", "alerta", "descripcion")
    list_filter = ("tipo", "severidad", "estado")

@admin.register(EventAudit)
class EventAuditAdmin(admin.ModelAdmin):
    list_display = ("event", "action", "when", "user", "user_name")
    search_fields = ("event__codigo", "action", "user_name")

@admin.register(Lookup)
class LookupAdmin(admin.ModelAdmin):
    list_display = ("key", "value", "is_active", "order")
    list_filter = ("key", "is_active")
    list_editable = ("is_active", "order")

@admin.register(AppSetting)
class AppSettingAdmin(admin.ModelAdmin):
    list_display = ("key", "value")