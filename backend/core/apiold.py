from django.contrib.auth import authenticate, login, logout
from django.http import JsonResponse
from django.views.decorators.http import require_http_methods
from django.views.decorators.csrf import csrf_exempt, ensure_csrf_cookie

from rest_framework import viewsets, permissions
from rest_framework.decorators import action
from rest_framework.response import Response
from django.db.models import Count

from .models import Event, AuditLog
from .models import Lookup, AppSetting

# ---------- AUTH SPA ----------

@ensure_csrf_cookie
@require_http_methods(["GET"])
def csrf_view(request):
    # Solo para setear la cookie csrftoken
    return JsonResponse({"ok": True})


@csrf_exempt
@require_http_methods(["POST"])
def api_login(request):
    """
    Login por sesión (cookie).
    Acepta JSON: {"username":"", "password":""}
    """
    import json

    if request.content_type and "application/json" in request.content_type:
        payload = json.loads(request.body.decode("utf-8"))
        username = payload.get("username", "")
        password = payload.get("password", "")
    else:
        username = request.POST.get("username", "")
        password = request.POST.get("password", "")

    user = authenticate(request, username=username, password=password)
    if not user:
        return JsonResponse({"ok": False, "error": "Credenciales inválidas."}, status=401)

    login(request, user)
    groups = list(user.groups.values_list("name", flat=True))

    return JsonResponse({
        "ok": True,
        "user": {"id": user.id, "username": user.username, "groups": groups, "is_superuser": user.is_superuser}
    })


@csrf_exempt
@require_http_methods(["POST"])
def api_logout(request):
    logout(request)
    return JsonResponse({"ok": True})


@require_http_methods(["GET"])
def me_view(request):
    if not request.user.is_authenticated:
        return JsonResponse({"user": None}, status=401)

    u = request.user
    groups = list(u.groups.values_list("name", flat=True))
    return JsonResponse({
        "user": {"id": u.id, "username": u.username, "groups": groups, "is_superuser": u.is_superuser}
    })


# ---------- HELPERS ----------

def _next_codigo(tipo: str) -> str:
    tipo = (tipo or "EVT").upper().strip()
    prefix = tipo if tipo in ("INC", "VUL", "EVT", "FP") else "EVT"

    last = Event.objects.filter(codigo__startswith=f"{prefix}-").order_by("-id").first()
    if not last:
        return f"{prefix}-000001"

    try:
        n = int(last.codigo.split("-")[1])
    except Exception:
        n = last.id

    return f"{prefix}-{n+1:06d}"


def _audit(request, evento_codigo: str, accion: str, cambios: str):
    u = request.user if request.user.is_authenticated else None
    AuditLog.objects.create(
        evento_codigo=evento_codigo,
        accion=accion,
        usuario=u,
        usuario_nombre=(u.username if u else ""),
        cambios=cambios or "",
    )


# ---------- API REST ----------

class EventViewSet(viewsets.ModelViewSet):
    queryset = Event.objects.all().order_by("-created_at")
    permission_classes = [permissions.IsAuthenticated]

    def list(self, request, *args, **kwargs):
        return Response(list(self.get_queryset().values()))

    def retrieve(self, request, pk=None):
        ev = Event.objects.get(pk=pk)
        return Response({
            "id": str(ev.id),
            "codigo": ev.codigo,
            "fecha": str(ev.fecha),
            "tipo": ev.tipo,
            "alerta": ev.alerta,
            "componente": ev.componente,
            "severidad": ev.severidad,
            "estado": ev.estado,
            "ip_origen": ev.ip_origen,
            "ip_destino": ev.ip_destino,
            "responsable": ev.responsable,
            "ticket": ev.ticket,
            "fuente": ev.fuente,
            "area": ev.area,
            "geolocalizacion": ev.geolocalizacion,
            "reputacion": ev.reputacion,
            "descripcion": ev.descripcion,
            "seguimiento": ev.seguimiento,
            "creado_por": str(ev.creado_por_id) if ev.creado_por_id else None,
            "ultima_edicion": str(ev.ultima_edicion_id) if ev.ultima_edicion_id else None,
            "created_at": ev.created_at.isoformat(),
            "updated_at": ev.updated_at.isoformat(),
        })

    def create(self, request, *args, **kwargs):
        p = request.data
        tipo = (p.get("tipo") or "EVT").upper().strip()
        codigo = p.get("codigo") or _next_codigo(tipo)

        ev = Event.objects.create(
            codigo=codigo,
            fecha=p.get("fecha") or None,
            tipo=tipo,
            alerta=p.get("alerta", ""),
            componente=p.get("componente", ""),
            severidad=p.get("severidad", ""),
            estado=p.get("estado", "Abierto"),
            ip_origen=p.get("ip_origen", ""),
            ip_destino=p.get("ip_destino", ""),
            responsable=p.get("responsable", ""),
            ticket=p.get("ticket", ""),
            fuente=p.get("fuente", ""),
            area=p.get("area", ""),
            geolocalizacion=p.get("geolocalizacion", ""),
            reputacion=p.get("reputacion", ""),
            descripcion=p.get("descripcion", ""),
            seguimiento=p.get("seguimiento", ""),
            creado_por=request.user,
            ultima_edicion=request.user,
        )
        _audit(request, ev.codigo, "Creó", "_: CREATED")
        return Response({"id": str(ev.id), "codigo": ev.codigo}, status=201)

    def update(self, request, pk=None, *args, **kwargs):
        ev = Event.objects.get(pk=pk)
        p = request.data

        changed = []

        def ch(field):
            old = getattr(ev, field)
            new = p.get(field, old)
            if new != old:
                changed.append(f"{field}: {old} → {new}")
                setattr(ev, field, new)

        for f in ["fecha","tipo","alerta","componente","severidad","estado","ip_origen","ip_destino",
                  "responsable","ticket","fuente","area","geolocalizacion","reputacion","descripcion","seguimiento"]:
            ch(f)

        ev.ultima_edicion = request.user
        ev.save()

        if changed:
            _audit(request, ev.codigo, "Editó", "\n".join(changed))

        return Response({"ok": True})

    @action(detail=False, methods=["get"])
    def metrics(self, request):
        total = Event.objects.count()
        abiertos = Event.objects.filter(estado__iexact="Abierto").count()
        criticos = Event.objects.filter(severidad__iexact="Crítica").count()
        by_tipo = list(Event.objects.values("tipo").annotate(count=Count("id")).order_by("-count"))
        return Response({"total": total, "abiertos": abiertos, "criticos": criticos, "by_tipo": by_tipo})

    @action(detail=False, methods=["post"])
    def generate_codigo(self, request):
        tipo = (request.data.get("tipo") or "EVT").upper().strip()
        return Response({"codigo": _next_codigo(tipo)})


class AuditLogViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = AuditLog.objects.all().order_by("-created_at")
    permission_classes = [permissions.IsAuthenticated]

    def list(self, request, *args, **kwargs):
        data = []
        for a in self.get_queryset():
            data.append({
                "id": str(a.id),
                "evento_codigo": a.evento_codigo,
                "accion": a.accion,
                "usuario": str(a.usuario_id) if a.usuario_id else None,
                "usuario_nombre": a.usuario_nombre,
                "cambios": a.cambios,
                "created_at": a.created_at.isoformat(),
            })
        return Response(data)
@require_http_methods(["GET"])
def lookups_view(request):
    if not request.user.is_authenticated:
        return JsonResponse({"error": "No autenticado"}, status=401)

    qs = Lookup.objects.filter(is_active=True).order_by("key", "order", "value")
    data = {}
    for x in qs:
        data.setdefault(x.key, []).append(x.value)

    # settings (jira base url)
    jira = AppSetting.objects.filter(key="jira_base_url").first()
    data["jira_base_url"] = jira.value if jira else ""

    return JsonResponse(data)


@csrf_exempt
@require_http_methods(["POST"])
def set_jira_base_url(request):
    # solo para JEFE/superuser (si querés)
    if not request.user.is_authenticated:
        return JsonResponse({"error": "No autenticado"}, status=401)

    import json
    payload = json.loads(request.body.decode("utf-8"))
    url = payload.get("jira_base_url", "").strip()

    AppSetting.objects.update_or_create(
        key="jira_base_url",
        defaults={"value": url},
    )
    return JsonResponse({"ok": True})
