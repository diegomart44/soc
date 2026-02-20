from rest_framework import serializers
from .models import Event, EventAudit, Lookup


def _is_boss(user):
    if not user or not getattr(user, "is_authenticated", False):
        return False
    if getattr(user, "is_superuser", False):
        return True
    # Si alguien tiene "Analista" + "Jefe" (configuración errónea),
    # lo tratamos como Analista para evitar privilegios indebidos.
    try:
        if user.groups.filter(name="Analista").exists():
            return False
        return user.groups.filter(name="Jefe").exists()
    except Exception:
        return False


def _is_analyst(user):
    if not user or not getattr(user, "is_authenticated", False):
        return False
    return user.groups.filter(name="Analista").exists()


def _created_by_is_analyst(event):
    u = getattr(event, "creado_por", None)
    if not u:
        return False
    return u.groups.filter(name="Analista").exists()


class EventSerializer(serializers.ModelSerializer):
    creado_por_is_analyst = serializers.SerializerMethodField()
    can_edit = serializers.SerializerMethodField()
    creado_por_name = serializers.SerializerMethodField()

    class Meta:
        model = Event
        fields = "__all__"
        read_only_fields = (
            "id",
            "created_at",
            "updated_at",
            "creado_por",
            "ultima_edicion",
            "creado_por_is_analyst",
            "can_edit",
            "creado_por_name",
        )

    def get_creado_por_is_analyst(self, obj):
        return _created_by_is_analyst(obj)

    def get_creado_por_name(self, obj):
        u = getattr(obj, "creado_por", None)
        if not u:
            return ""
        full = (u.get_full_name() or "").strip()
        return full if full else u.username

    def get_can_edit(self, obj):
        request = self.context.get("request")
        user = getattr(request, "user", None)

        if not user or not user.is_authenticated:
            return False

        if _is_boss(user):
            return True

        if _is_analyst(user):
            return _created_by_is_analyst(obj)

        return False


class EventAuditSerializer(serializers.ModelSerializer):
    # ✅ en pantalla queremos username
    user_name = serializers.SerializerMethodField()

    def get_user_name(self, obj):
        u = getattr(obj, "user", None)
        if u:
            return getattr(u, "username", "") or ""
        return getattr(obj, "user_name", "") or ""

    class Meta:
        model = EventAudit
        fields = "__all__"


class LookupSerializer(serializers.ModelSerializer):
    class Meta:
        model = Lookup
        fields = "__all__"