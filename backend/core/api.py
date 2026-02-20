import io
import json

from django.contrib.auth import authenticate, login, logout
from django.contrib.auth.models import User
from django.db.models import Q
from django.http import HttpResponse, JsonResponse
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt, ensure_csrf_cookie
from django.views.decorators.http import require_http_methods

from rest_framework import permissions, viewsets
from rest_framework.authentication import SessionAuthentication
from rest_framework.decorators import action
from rest_framework.response import Response

from openpyxl import Workbook
from openpyxl.utils import get_column_letter
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas

from .models import AppSetting, Event, EventAudit, Lookup
from .permissions import CanEditEvent
from .serializers import EventAuditSerializer, EventSerializer


# -----------------------------
# Helpers de roles
# -----------------------------


def is_boss(user) -> bool:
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


def is_analyst(user) -> bool:
    if not user or not getattr(user, "is_authenticated", False):
        return False
    try:
        return user.groups.filter(name="Analista").exists()
    except Exception:
        return False


def _user_display(user) -> str:
    if not user or not getattr(user, "is_authenticated", False):
        return ""
    # Auditoría: mostrar usuario (username), no nombre/apellido
    return getattr(user, "username", "")


def _role_label(user) -> str:
    if not user or not getattr(user, "is_authenticated", False):
        return "Usuario"
    if getattr(user, "is_superuser", False):
        return "Jefe SOC"
    if is_boss(user):
        return "Jefe SOC"
    if is_analyst(user):
        return "Analista SOC"
    return "Usuario"


def _display_name(user) -> str:
    if not user or not getattr(user, "is_authenticated", False):
        return "Usuario"
    first = (getattr(user, "first_name", "") or "").strip()
    if first:
        return first
    full = (user.get_full_name() or "").strip()
    if full:
        # si no hay first_name, usar el primer token del full_name
        return full.split(" ", 1)[0]
    return getattr(user, "username", "Usuario")


def _next_codigo(tipo: str) -> str:
    tipo = (tipo or "EVT").upper().strip()
    prefix = tipo if tipo in ("INC", "VUL", "EVT", "FP") else "EVT"

    last = Event.objects.filter(codigo__startswith=f"{prefix}-").order_by("-id").first()
    if not last or not last.codigo:
        return f"{prefix}-000001"

    try:
        n = int((last.codigo or "").split("-")[1])
    except Exception:
        n = last.id

    return f"{prefix}-{n + 1:06d}"


def _diff_event(before: Event, after: Event) -> str:
    fields = [
        "fecha",
        "tipo",
        "alerta",
        "componente",
        "severidad",
        "estado",
        "ip_origen",
        "ip_destino",
        "responsable",
        "ticket",
        "fuente",
        "area",
        "geolocalizacion",
        "reputacion",
        "descripcion",
        "seguimiento",
    ]
    lines = []
    for f in fields:
        old = getattr(before, f, "")
        new = getattr(after, f, "")
        if old != new:
            lines.append(f"{f}: {old} → {new}")
    return "\n".join(lines)


def audit_log(event: Event, action: str, request, changes_text: str = ""):
    user = getattr(request, "user", None)
    EventAudit.objects.create(
        event=event,
        action=action,
        user=user if user and user.is_authenticated else None,
        user_name=_user_display(user),
        changes=changes_text or "",
        when=timezone.now(),
    )


# -----------------------------
# Auth (SPA)
# -----------------------------


@ensure_csrf_cookie
@require_http_methods(["GET"])
def csrf_view(request):
    return JsonResponse({"ok": True})


@csrf_exempt
@require_http_methods(["POST"])
def api_login(request):
    try:
        data = json.loads(request.body.decode("utf-8"))
    except Exception:
        data = request.POST

    username = data.get("username")
    password = data.get("password")

    user = authenticate(request, username=username, password=password)
    if not user:
        return JsonResponse({"ok": False, "error": "Credenciales inválidas."}, status=401)

    login(request, user)
    groups = list(user.groups.values_list("name", flat=True))
    return JsonResponse(
        {
            "ok": True,
            "user": {
                "id": user.id,
                "username": user.username,
                "groups": groups,
                "is_superuser": user.is_superuser,
                "first_name": user.first_name,
                "last_name": user.last_name,
                "full_name": (user.get_full_name() or "").strip(),
                "display_name": _display_name(user),
                "role": _role_label(user),
            },
        }
    )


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
    return JsonResponse(
        {
            "user": {
                "id": u.id,
                "username": u.username,
                "groups": groups,
                "is_superuser": u.is_superuser,
                "first_name": u.first_name,
                "last_name": u.last_name,
                "full_name": (u.get_full_name() or "").strip(),
                "display_name": _display_name(u),
                "role": _role_label(u),
            }
        }
    )


@require_http_methods(["GET"])
def users_view(request):
    """Lista de usuarios para combobox (Responsable)."""
    if not request.user.is_authenticated:
        return JsonResponse({"detail": "Unauthorized"}, status=401)

    qs = User.objects.all().order_by("username")
    out = []
    for u in qs:
        out.append(
            {
                "id": u.id,
                "username": u.username,
                "first_name": u.first_name,
                "last_name": u.last_name,
                "full_name": (u.get_full_name() or "").strip(),
                "display_name": _display_name(u),
                "role": _role_label(u),
            }
        )
    return JsonResponse({"ok": True, "users": out})


# -----------------------------
# Lookups / Settings
# -----------------------------


@require_http_methods(["GET"])
def lookups_view(request):
    if not request.user.is_authenticated:
        return JsonResponse({"detail": "Unauthorized"}, status=401)

    data = {}
    for key, _label in Lookup.KEY_CHOICES:
        data[key] = list(
            Lookup.objects.filter(key=key, is_active=True)
            .order_by("order", "value")
            .values_list("value", flat=True)
        )
    return JsonResponse({"ok": True, "lookups": data})


@csrf_exempt
@require_http_methods(["POST"])
def set_jira_base_url(request):
    if not request.user.is_authenticated:
        return JsonResponse({"detail": "Unauthorized"}, status=401)
    if not is_boss(request.user):
        return JsonResponse({"detail": "Permiso denegado"}, status=403)

    try:
        data = json.loads(request.body.decode("utf-8"))
    except Exception:
        data = request.POST

    url = (data.get("jira_base_url") or "").strip()
    AppSetting.objects.update_or_create(key="jira_base_url", defaults={"value": url})
    return JsonResponse({"ok": True, "jira_base_url": url})


# -----------------------------
# DRF Auth: evitar CSRF en local
# -----------------------------


class CsrfExemptSessionAuthentication(SessionAuthentication):
    def enforce_csrf(self, request):
        return


# -----------------------------
# API REST
# -----------------------------


class EventViewSet(viewsets.ModelViewSet):
    queryset = Event.objects.all().order_by("-id")
    serializer_class = EventSerializer
    permission_classes = [permissions.IsAuthenticated]
    authentication_classes = [CsrfExemptSessionAuthentication]

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx["request"] = self.request
        return ctx

    def get_queryset(self):
        qs = super().get_queryset()
        q = (self.request.query_params.get("q") or "").strip()
        tipo = (self.request.query_params.get("tipo") or "").strip()
        severidad = (self.request.query_params.get("severidad") or "").strip()
        estado = (self.request.query_params.get("estado") or "").strip()
        fecha_from = (self.request.query_params.get("fecha_from") or "").strip()
        fecha_to = (self.request.query_params.get("fecha_to") or "").strip()

        if q:
            qs = qs.filter(
                Q(codigo__icontains=q)
                | Q(alerta__icontains=q)
                | Q(componente__icontains=q)
                | Q(descripcion__icontains=q)
                | Q(seguimiento__icontains=q)
                | Q(ip_origen__icontains=q)
                | Q(ip_destino__icontains=q)
                | Q(responsable__icontains=q)
                | Q(ticket__icontains=q)
                | Q(fuente__icontains=q)
                | Q(area__icontains=q)
            )
        if tipo:
            qs = qs.filter(tipo__iexact=tipo)
        if severidad:
            qs = qs.filter(severidad__iexact=severidad)
        if estado:
            qs = qs.filter(estado__iexact=estado)

        # Filtro de fechas (Bitácora)
        if fecha_from:
            qs = qs.filter(fecha__gte=fecha_from)
        if fecha_to:
            qs = qs.filter(fecha__lte=fecha_to)

        # Permisos de visualización
        user = self.request.user
        if is_boss(user):
            return qs

        if is_analyst(user):
            analyst_ids = User.objects.filter(groups__name="Analista").values_list("id", flat=True)
            boss_ids = User.objects.filter(Q(is_superuser=True) | Q(groups__name="Jefe")).values_list("id", flat=True)
            return qs.filter(creado_por_id__in=list(analyst_ids) + list(boss_ids))

        # otros usuarios: por defecto solo lo propio
        return qs.filter(creado_por=user)

    def perform_create(self, serializer):
        # si no viene codigo, lo generamos por tipo
        tipo = (serializer.validated_data.get("tipo") or "EVT")
        codigo = serializer.validated_data.get("codigo")
        if not codigo:
            # si llega "Incidente" etc, normalizamos
            t = (tipo or "").upper().strip()
            if t in ("INCIDENTE", "INC"):
                pref = "INC"
            elif t in ("VULNERABILIDAD", "VUL"):
                pref = "VUL"
            elif t in ("FALSO POSITIVO", "FP"):
                pref = "FP"
            else:
                pref = "EVT"
            codigo = _next_codigo(pref)

        ev = serializer.save(
            codigo=codigo,
            creado_por=self.request.user,
            ultima_edicion=self.request.user,
        )
        audit_log(ev, "Creó", self.request, changes_text="_: CREATED")

    def update(self, request, *args, **kwargs):
        ev = self.get_object()
        if not CanEditEvent().has_object_permission(request, self, ev):
            return Response({"detail": "No tenés permisos para editar este evento."}, status=403)

        before = Event.objects.get(pk=ev.pk)
        response = super().update(request, *args, **kwargs)

        ev.refresh_from_db()
        ev.ultima_edicion = request.user
        ev.updated_at = timezone.now()
        ev.save()

        changes = _diff_event(before, ev)
        if changes.strip():
            audit_log(ev, "Editó", request, changes_text=changes)
        return response

    def partial_update(self, request, *args, **kwargs):
        ev = self.get_object()
        if not CanEditEvent().has_object_permission(request, self, ev):
            return Response({"detail": "No tenés permisos para editar este evento."}, status=403)

        before = Event.objects.get(pk=ev.pk)
        response = super().partial_update(request, *args, **kwargs)

        ev.refresh_from_db()
        ev.ultima_edicion = request.user
        ev.updated_at = timezone.now()
        ev.save()

        changes = _diff_event(before, ev)
        if changes.strip():
            audit_log(ev, "Editó", request, changes_text=changes)
        return response

    @action(detail=False, methods=["post"])
    def generate_codigo(self, request):
        tipo = (request.data.get("tipo") or "EVT").upper().strip()
        return Response({"codigo": _next_codigo(tipo)})

    @action(detail=True, methods=["get"], url_path="audit")
    def audit(self, request, pk=None):
        ev = self.get_object()
        logs = ev.audits.all().order_by("-id")
        return Response(EventAuditSerializer(logs, many=True).data)

    @action(detail=False, methods=["get"], url_path="export-excel")
    def export_excel(self, request):
        if not is_boss(request.user):
            return Response({"detail": "Permiso denegado"}, status=403)

        qs = self.get_queryset().order_by("-created_at")

        wb = Workbook()
        ws = wb.active
        ws.title = "Bitacora"

        headers = [
            "Código",
            "Fecha",
            "Tipo",
            "Ticket",
            "Alerta",
            "Componente",
            "Severidad",
            "Estado",
            "IP Origen",
            "IP Destino",
            "Responsable",
            "Fuente",
            "Área",
            "Geolocalización",
            "Reputación",
            "Descripción",
            "Seguimiento",
            "Creado por",
            "Última edición",
            "Creado",
            "Actualizado",
        ]
        ws.append(headers)

        for ev in qs:
            ws.append(
                [
                    ev.codigo or "",
                    str(ev.fecha or ""),
                    ev.tipo or "",
                    ev.ticket or "",
                    ev.alerta or "",
                    ev.componente or "",
                    ev.severidad or "",
                    ev.estado or "",
                    ev.ip_origen or "",
                    ev.ip_destino or "",
                    ev.responsable or "",
                    ev.fuente or "",
                    ev.area or "",
                    ev.geolocalizacion or "",
                    ev.reputacion or "",
                    (ev.descripcion or "")[:30000],
                    (ev.seguimiento or "")[:30000],
                    getattr(ev.creado_por, "username", "") if ev.creado_por else "",
                    getattr(ev.ultima_edicion, "username", "") if ev.ultima_edicion else "",
                    ev.created_at.strftime("%Y-%m-%d %H:%M:%S") if ev.created_at else "",
                    ev.updated_at.strftime("%Y-%m-%d %H:%M:%S") if ev.updated_at else "",
                ]
            )

        for col_idx, _ in enumerate(headers, start=1):
            ws.column_dimensions[get_column_letter(col_idx)].width = 18

        bio = io.BytesIO()
        wb.save(bio)
        bio.seek(0)

        filename = f"bitacora_soc_{timezone.now().strftime('%Y%m%d_%H%M%S')}.xlsx"
        resp = HttpResponse(
            bio.getvalue(),
            content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        )
        resp["Content-Disposition"] = f'attachment; filename="{filename}"'
        return resp

    @action(detail=False, methods=["get"], url_path="export-pdf")
    def export_pdf(self, request):
        if not is_boss(request.user):
            return Response({"detail": "Permiso denegado"}, status=403)

        qs = self.get_queryset().order_by("-created_at")[:2000]
        bio = io.BytesIO()
        c = canvas.Canvas(bio, pagesize=A4)
        _w, h = A4

        y = h - 40
        c.setFont("Helvetica-Bold", 14)
        c.drawString(40, y, "Bitácora SOC - Export")
        y -= 18
        c.setFont("Helvetica", 9)
        c.drawString(40, y, f"Generado: {timezone.now().strftime('%Y-%m-%d %H:%M:%S')}")
        y -= 22

        c.setFont("Helvetica-Bold", 8)
        c.drawString(40, y, "Código")
        c.drawString(110, y, "Fecha")
        c.drawString(165, y, "Tipo")
        c.drawString(215, y, "Sev")
        c.drawString(255, y, "Estado")
        c.drawString(315, y, "Componente")
        c.drawString(430, y, "Alerta")
        y -= 12
        c.setFont("Helvetica", 8)

        def new_page():
            nonlocal y
            c.showPage()
            y = h - 40
            c.setFont("Helvetica-Bold", 10)
            c.drawString(40, y, "Bitácora SOC - Export (cont.)")
            y -= 18
            c.setFont("Helvetica", 8)

        for ev in qs:
            if y < 60:
                new_page()
            c.drawString(40, y, (ev.codigo or "")[:12])
            c.drawString(110, y, str(ev.fecha or ""))
            c.drawString(165, y, (ev.tipo or "")[:10])
            c.drawString(215, y, (ev.severidad or "")[:10])
            c.drawString(255, y, (ev.estado or "")[:12])
            c.drawString(315, y, (ev.componente or "")[:20])
            c.drawString(430, y, (ev.alerta or "")[:35])
            y -= 11

        c.showPage()
        c.save()
        bio.seek(0)

        filename = f"bitacora_soc_{timezone.now().strftime('%Y%m%d_%H%M%S')}.pdf"
        resp = HttpResponse(bio.getvalue(), content_type="application/pdf")
        resp["Content-Disposition"] = f'attachment; filename="{filename}"'
        return resp

    @action(detail=True, methods=["get"], url_path="pdf")
    def pdf_event(self, request, pk=None):
        if not is_boss(request.user):
            return Response({"detail": "Permiso denegado"}, status=403)

        ev = self.get_object()
        audits = EventAudit.objects.filter(event=ev).order_by("-when")[:50]

        bio = io.BytesIO()
        c = canvas.Canvas(bio, pagesize=A4)
        _w, h = A4

        y = h - 40
        c.setFont("Helvetica-Bold", 14)
        c.drawString(40, y, f"Reporte SOC - {ev.codigo or ev.id}")
        y -= 18
        c.setFont("Helvetica", 9)
        c.drawString(40, y, f"Generado: {timezone.now().strftime('%Y-%m-%d %H:%M:%S')}")
        y -= 22

        c.setFont("Helvetica-Bold", 10)
        c.drawString(40, y, "Datos del evento")
        y -= 14
        c.setFont("Helvetica", 9)

        fields = [
            ("Código", ev.codigo),
            ("Fecha", str(ev.fecha)),
            ("Tipo", ev.tipo),
            ("Alerta", ev.alerta),
            ("Componente", ev.componente),
            ("Severidad", ev.severidad),
            ("Estado", ev.estado),
            ("IP Origen", ev.ip_origen),
            ("IP Destino", ev.ip_destino),
            ("Responsable", ev.responsable),
            ("Ticket", ev.ticket),
            ("Fuente", ev.fuente),
            ("Área", ev.area),
            ("Geolocalización", ev.geolocalizacion),
            ("Reputación", ev.reputacion),
        ]

        for label, val in fields:
            if y < 80:
                c.showPage()
                y = h - 40
            c.setFont("Helvetica-Bold", 9)
            c.drawString(40, y, f"{label}:")
            c.setFont("Helvetica", 9)
            c.drawString(140, y, (val or "—")[:90])
            y -= 12

        def draw_multiline(title: str, text: str):
            nonlocal y
            if y < 120:
                c.showPage()
                y = h - 40
            c.setFont("Helvetica-Bold", 10)
            c.drawString(40, y, title)
            y -= 14
            c.setFont("Helvetica", 9)
            lines = (text or "—").splitlines() or ["—"]
            for line in lines:
                for chunk_start in range(0, len(line), 110):
                    if y < 60:
                        c.showPage()
                        y = h - 40
                        c.setFont("Helvetica", 9)
                    c.drawString(40, y, line[chunk_start : chunk_start + 110])
                    y -= 11
            y -= 6

        draw_multiline("Descripción", ev.descripcion)
        draw_multiline("Seguimiento", ev.seguimiento)

        if y < 120:
            c.showPage()
            y = h - 40
        c.setFont("Helvetica-Bold", 10)
        c.drawString(40, y, "Auditoría (últimos cambios)")
        y -= 14
        c.setFont("Helvetica", 8)

        for a in audits:
            if y < 60:
                c.showPage()
                y = h - 40
                c.setFont("Helvetica", 8)
            head = f"{a.when.strftime('%Y-%m-%d %H:%M:%S')} — {a.user_name or 'admin'} — {a.action}"
            c.drawString(40, y, head[:120])
            y -= 10
            changes = (a.changes or "").splitlines()
            for ch in changes[:12]:
                if y < 60:
                    c.showPage()
                    y = h - 40
                    c.setFont("Helvetica", 8)
                c.drawString(60, y, ("- " + ch)[:120])
                y -= 10
            y -= 4

        c.showPage()
        c.save()
        bio.seek(0)

        filename = f"{(ev.codigo or 'evento')}_{timezone.now().strftime('%Y%m%d_%H%M%S')}.pdf"
        resp = HttpResponse(bio.getvalue(), content_type="application/pdf")
        resp["Content-Disposition"] = f'attachment; filename="{filename}"'
        return resp


class AuditViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = EventAudit.objects.all().order_by("-when")
    serializer_class = EventAuditSerializer
    permission_classes = [permissions.IsAuthenticated]
    authentication_classes = [CsrfExemptSessionAuthentication]

    def get_queryset(self):
        qs = super().get_queryset()
        event_id = self.request.query_params.get("event")
        if event_id:
            try:
                qs = qs.filter(event_id=int(event_id))
            except Exception:
                pass
        return qs
