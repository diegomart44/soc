import json
import io
from django.utils import timezone
from django.contrib.auth import authenticate, login, logout
from django.db.models import Count
from django.http import JsonResponse, HttpResponse
from django.views.decorators.csrf import csrf_exempt, ensure_csrf_cookie
from django.views.decorators.http import require_http_methods
from django.db.models import Q
from rest_framework import viewsets, permissions
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.authentication import SessionAuthentication
from .models import Event, EventAudit, Lookup, AppSetting
from .serializers import EventSerializer, EventAuditSerializer

# Export helpers
from openpyxl import Workbook
from openpyxl.utils import get_column_letter
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas


def is_boss(user) -> bool:
    """Jefe SOC: superuser o pertenece al grupo 'Jefe'."""
    if not user or not getattr(user, "is_authenticated", False):
        return False
    if getattr(user, "is_superuser", False):
        return True
    try:
        return user.groups.filter(name="Jefe").exists()
    except Exception:
        return False


class BossWritePermission(permissions.BasePermission):
    """Lectura para autenticados. Escritura/export para Jefe (o superuser)."""

    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        if request.method in ("GET", "HEAD", "OPTIONS"):
            return True

        # Crear evento: Analista o Jefe
        if request.method == "POST":
            if is_boss(request.user):
                return True
            try:
                return request.user.groups.filter(name="Analista").exists()
            except Exception:
                return False

        # Editar/borrar: solo Jefe
        return is_boss(request.user)


def _diff_lines(before: Event, after: Event, updated_fields: dict) -> str:
    """Devuelve un texto amigable de cambios (una línea por campo)."""
    lines = []
    for k, new_val in updated_fields.items():
        try:
            old_val = getattr(before, k)
        except Exception:
            continue
        if old_val != new_val:
            lines.append(f"{k}: {old_val} → {new_val}")
    return "\n".join(lines)

class CsrfExemptSessionAuthentication(SessionAuthentication):
    def enforce_csrf(self, request):
        return

class EventViewSet(viewsets.ModelViewSet):
    queryset = Event.objects.all().order_by("-created_at")
    serializer_class = EventSerializer
    permission_classes = [BossWritePermission]
    authentication_classes = [CsrfExemptSessionAuthentication]

    def get_queryset(self):
        qs = super().get_queryset()
        q = (self.request.query_params.get("q") or "").strip()
        tipo = (self.request.query_params.get("tipo") or "").strip()
        severidad = (self.request.query_params.get("severidad") or "").strip()
        estado = (self.request.query_params.get("estado") or "").strip()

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
        return qs

    def perform_create(self, serializer):
        ev = serializer.save(creado_por=self.request.user, ultima_edicion=self.request.user)
        # Auditoría automática (para que el frontend no tenga que insertar audit_log)
        EventAudit.objects.create(
            event=ev,
            action="Creó",
            user=self.request.user,
            user_name=getattr(self.request.user, "username", ""),
            changes="_: CREATED",
        )

    def perform_update(self, serializer):
        before = Event.objects.get(pk=serializer.instance.pk)
        ev = serializer.save(ultima_edicion=self.request.user)
        changes = _diff_lines(before, ev, serializer.validated_data)
        if changes:
            EventAudit.objects.create(
                event=ev,
                action="Editó",
                user=self.request.user,
                user_name=getattr(self.request.user, "username", ""),
                changes=changes,
            )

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
        prefix = tipo if tipo in ("INC", "VUL", "EVT", "FP") else "EVT"
        last = Event.objects.filter(codigo__startswith=f"{prefix}-").order_by("-id").first()
        if not last or not last.codigo:
            new_code = f"{prefix}-000001"
        else:
            try:
                n = int(last.codigo.split("-")[1])
                new_code = f"{prefix}-{n+1:06d}"
            except:
                new_code = f"{prefix}-{last.id+1:06d}"
        return Response({"codigo": new_code})

    @action(detail=False, methods=["get"], url_path="export-excel")
    def export_excel(self, request):
        """Exporta la lista (con filtros) a Excel."""
        if not is_boss(request.user):
            return Response({"detail": "Permiso denegado"}, status=403)

        qs = self.get_queryset().order_by("-created_at")

        wb = Workbook()
        ws = wb.active
        ws.title = "Bitacora"

        headers = [
            "Código", "Fecha", "Tipo", "Alerta", "Componente", "Severidad", "Estado",
            "IP Origen", "IP Destino", "Responsable", "Ticket", "Fuente", "Área",
            "Geolocalización", "Reputación", "Descripción", "Seguimiento",
            "Creado por", "Última edición", "Creado", "Actualizado",
        ]
        ws.append(headers)

        for ev in qs:
            ws.append([
                ev.codigo or "",
                str(ev.fecha or ""),
                ev.tipo or "",
                ev.alerta or "",
                ev.componente or "",
                ev.severidad or "",
                ev.estado or "",
                ev.ip_origen or "",
                ev.ip_destino or "",
                ev.responsable or "",
                ev.ticket or "",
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
            ])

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
        """Exporta la lista (con filtros) a PDF."""
        if not is_boss(request.user):
            return Response({"detail": "Permiso denegado"}, status=403)

        qs = self.get_queryset().order_by("-created_at")[:2000]
        bio = io.BytesIO()
        c = canvas.Canvas(bio, pagesize=A4)
        w, h = A4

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
        """PDF detallado de un evento."""
        if not is_boss(request.user):
            return Response({"detail": "Permiso denegado"}, status=403)

        ev = self.get_object()
        audits = EventAudit.objects.filter(event=ev).order_by("-when")[:50]

        bio = io.BytesIO()
        c = canvas.Canvas(bio, pagesize=A4)
        w, h = A4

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
                c.showPage(); y = h - 40
            c.setFont("Helvetica-Bold", 9)
            c.drawString(40, y, f"{label}:")
            c.setFont("Helvetica", 9)
            c.drawString(140, y, (val or "—")[:90])
            y -= 12

        def draw_multiline(title: str, text: str):
            nonlocal y
            if y < 120:
                c.showPage(); y = h - 40
            c.setFont("Helvetica-Bold", 10)
            c.drawString(40, y, title)
            y -= 14
            c.setFont("Helvetica", 9)
            lines = (text or "—").splitlines() or ["—"]
            for line in lines:
                for chunk_start in range(0, len(line), 110):
                    if y < 60:
                        c.showPage(); y = h - 40
                        c.setFont("Helvetica", 9)
                    c.drawString(40, y, line[chunk_start:chunk_start+110])
                    y -= 11
            y -= 6

        draw_multiline("Descripción", ev.descripcion)
        draw_multiline("Seguimiento", ev.seguimiento)

        if y < 120:
            c.showPage(); y = h - 40
        c.setFont("Helvetica-Bold", 10)
        c.drawString(40, y, "Auditoría (últimos cambios)")
        y -= 14
        c.setFont("Helvetica", 8)

        for a in audits:
            if y < 60:
                c.showPage(); y = h - 40
                c.setFont("Helvetica", 8)
            head = f"{a.when.strftime('%Y-%m-%d %H:%M:%S')} — {a.user_name or 'admin'} — {a.action}"
            c.drawString(40, y, head[:120])
            y -= 10
            changes = (a.changes or "").splitlines()
            for ch in changes[:12]:
                if y < 60:
                    c.showPage(); y = h - 40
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

@ensure_csrf_cookie
def csrf_view(request):
    return JsonResponse({"ok": True})

@csrf_exempt
@require_http_methods(["POST"])
def api_login(request):
    try:
        data = json.loads(request.body)
        username = data.get("username")
        password = data.get("password")
    except:
        username = request.POST.get("username")
        password = request.POST.get("password")
    user = authenticate(request, username=username, password=password)
    if user:
        login(request, user)
        return JsonResponse({"ok": True, "user": {"username": user.username, "id": user.id}})
    return JsonResponse({"ok": False, "error": "Credenciales inválidas"}, status=401)

@csrf_exempt
def api_logout(request):
    logout(request)
    return JsonResponse({"ok": True})

@require_http_methods(["GET"])
def me_view(request):
    if not request.user.is_authenticated:
        return JsonResponse({"user": None}, status=401)
    u = request.user
    groups = list(u.groups.values_list("name", flat=True))
    return JsonResponse({"user": {"id": u.id, "username": u.username, "groups": groups, "is_superuser": u.is_superuser}})

@require_http_methods(["GET"])
def lookups_view(request):
    qs = Lookup.objects.filter(is_active=True).order_by("key", "order", "value")
    data = {}
    for x in qs:
        data.setdefault(x.key, []).append(x.value)
    
    # Agregamos la URL de Jira si existe
    jira = AppSetting.objects.filter(key="jira_base_url").first()
    data["jira_base_url"] = jira.value if jira else ""
    return JsonResponse(data)

# --- ESTA ES LA FUNCIÓN QUE FALTABA ---
@csrf_exempt
@require_http_methods(["POST"])
def set_jira_base_url(request):
    if not request.user.is_authenticated:
        return JsonResponse({"error": "No autenticado"}, status=401)

    try:
        payload = json.loads(request.body.decode("utf-8"))
        url = (payload.get("jira_base_url", "") or "").strip()
    except:
        return JsonResponse({"error": "JSON invalido"}, status=400)

    AppSetting.objects.update_or_create(
        key="jira_base_url",
        defaults={"value": url},
    )
    return JsonResponse({"ok": True})