from django.contrib import admin
from .models import Event, AuditLog, Lookup, AppSetting

@admin.register(Event)
class EventAdmin(admin.ModelAdmin):
    list_display = ("codigo", "fecha", "tipo", "severidad", "estado", "created_at")
    search_fields = ("codigo", "alerta", "descripcion", "ip_origen", "ip_destino", "ticket", "fuente", "area")
    list_filter = ("tipo", "severidad", "estado", "fecha")

@admin.register(AuditLog)
class AuditLogAdmin(admin.ModelAdmin):
    list_display = ("evento_codigo", "accion", "created_at", "usuario", "usuario_nombre")
    search_fields = ("evento_codigo", "accion", "usuario_nombre")
    list_filter = ("accion",)

@admin.register(Lookup)
class LookupAdmin(admin.ModelAdmin):
    list_display = ("key", "value", "is_active", "order")
    list_filter = ("key", "is_active")
    search_fields = ("value",)
    list_editable = ("is_active", "order")

@admin.register(AppSetting)
class AppSettingAdmin(admin.ModelAdmin):
    list_display = ("key", "value")
    search_fields = ("key",)
