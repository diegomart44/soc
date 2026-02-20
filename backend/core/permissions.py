from rest_framework.permissions import BasePermission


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


class CanEditEvent(BasePermission):
    """
    - Jefe/superuser: puede editar cualquiera
    - Analista: puede editar SOLO eventos creados por Analista
    """

    def has_object_permission(self, request, view, obj):
        user = request.user
        if not user or not user.is_authenticated:
            return False

        if _is_boss(user):
            return True

        if _is_analyst(user):
            return _created_by_is_analyst(obj)

        return False