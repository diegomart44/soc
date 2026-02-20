from django.contrib.auth.models import Group

ROLE_BOSS = "Jefe"
ROLE_ANALYST = "Analista"

def ensure_groups():
    Group.objects.get_or_create(name=ROLE_BOSS)
    Group.objects.get_or_create(name=ROLE_ANALYST)

def is_boss(user):
    return user.is_authenticated and (user.is_superuser or user.groups.filter(name=ROLE_BOSS).exists())

def can_edit_event(user, event):
    if not user.is_authenticated:
        return False
    if is_boss(user):
        return True
    # analista edita solo si lo creó
    return event.created_by_id == user.id

def client_ip(request):
    xff = request.META.get("HTTP_X_FORWARDED_FOR")
    if xff:
        return xff.split(",")[0].strip()
    return request.META.get("REMOTE_ADDR", "")

def audit_log(event, action, request, changes=None):
    from .models import EventAudit
    EventAudit.objects.create(
        event=event,
        action=action,
        user=request.user if request.user.is_authenticated else None,
        ip=client_ip(request),
        changes=changes or {},
    )

def next_event_code(tipo: str) -> str:
    from .models import Event
    tipo = (tipo or "EVT").upper().strip()
    prefix = tipo if tipo in ("INC", "VUL", "EVT", "FP") else "EVT"

    last = Event.objects.filter(event_code__startswith=f"{prefix}-").order_by("-id").first()
    if not last:
        return f"{prefix}-000001"

    try:
        n = int(last.event_code.split("-")[1])
    except Exception:
        n = last.id

    return f"{prefix}-{n+1:06d}"

def diff_event(before, after):
    fields = [
        "fecha","categoria","actividad","tipo","incidente","componente","responsable","equipo",
        "evento_seguridad","severidad","geolocalizacion","ip_origen","ip_destino",
        "reputacion","descripcion","estado","responsable_areas","fuente"
    ]
    out = {}
    for f in fields:
        b = getattr(before, f)
        a = getattr(after, f)
        if b != a:
            out[f] = {"old": b, "new": a}
    return out
