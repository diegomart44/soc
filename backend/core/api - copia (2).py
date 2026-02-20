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

from openpyxl import Workbook
from openpyxl.utils import get_column_letter
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
from reportlab.lib import colors
from reportlab.lib.units import cm
from reportlab.graphics.shapes import Drawing, String
from reportlab.graphics.charts.piecharts import Pie
from reportlab.graphics import renderPDF


def _user_display_name(u) -> str:
    if not u:
        return ""
    try:
        full = (u.get_full_name() or "").strip()
        if full:
            return full
    except Exception:
        pass
    return (getattr(u, "username", "") or "").strip()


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


def is_analyst(user) -> bool:
    """Analista SOC: pertenece al grupo 'Analista'."""
    if not user or not getattr(user, "is_authenticated", False):
        return False
    try:
        return user.groups.filter(name="Analista").exists()
    except Exception:
        return False


class EventPermission(permissions.BasePermission):
    """Permisos solicitados:

    - Lectura: usuarios autenticados.
    - Crear: Jefe o Analista.
    - Editar/Borrar:
        * Jefe: cualquier evento.
        * Analista: SOLO eventos propios (event.creado_por == request.user).
    """

    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False

        if request.method in ("GET", "HEAD", "OPTIONS"):
            return True

        if request.method == "POST":
            return is_boss(request.user) or is_analyst(request.user)

        # Para PATCH/PUT/DELETE, delegamos a object-permissions.
        return True

    def has_object_permission(self, request, view, obj):
        if request.method in ("GET", "HEAD", "OPTIONS"):
            return True

        if is_boss(request.user):
            return True

        # Analista: solo si lo creó
        if is_analyst(request.user):
            return getattr(obj, "creado_por_id", None) == request.user.id

        return False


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
    permission_classes = [EventPermission]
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
        EventAudit.objects.create(
            event=ev,
            action="Creó",
            user=self.request.user,
            user_name=_user_display_name(self.request.user),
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
                user_name=_user_display_name(self.request.user),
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
            except Exception:
                new_code = f"{prefix}-{last.id+1:06d}"
        return Response({"codigo": new_code})

    @action(detail=False, methods=["get"], url_path="export-excel")
    def export_excel(self, request):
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
        """Export PDF estilo 'Jira Pie Chart Report' (tabla + gráfico)"""
        if not is_boss(request.user):
            return Response({"detail": "Permiso denegado"}, status=403)

        # Filtros opcionales (ISO date: YYYY-MM-DD)
        date_from = request.query_params.get("from")
        date_to = request.query_params.get("to")

        qs = self.get_queryset().order_by("-created_at")
        if date_from:
            qs = qs.filter(fecha__gte=date_from)
        if date_to:
            qs = qs.filter(fecha__lte=date_to)

        # Límite de seguridad
        qs_export = qs[:5000]

        # Agrupaciones para gráfico/tabla
        comp = (
            qs.values("componente")
            .annotate(n=Count("id"))
            .order_by("-n")
        )
        assg = (
            qs.values("responsable")
            .annotate(n=Count("id"))
            .order_by("-n")
        )
        total = qs.count() or 1

        def _norm(v):
            v = (v or "").strip()
            return v if v else "Sin dato"

        comp_rows = [(_norm(r["componente"]), int(r["n"])) for r in comp]
        assg_rows = [(_norm(r["responsable"]), int(r["n"])) for r in assg]

        def _pct(n):
            return int(round((n / total) * 100.0))

        # ---------------- PDF ----------------
        bio = io.BytesIO()
        c = canvas.Canvas(bio, pagesize=A4)
        w, h = A4

        def header(title: str, subtitle: str = ""):
            c.setFont("Helvetica", 9)
            c.setFillColor(colors.black)
            c.drawString(40, h - 40, timezone.now().strftime("%d/%m/%y, %H:%M"))

            c.setFont("Helvetica-Bold", 12)
            c.drawString(40, h - 62, title)

            if subtitle:
                c.setFont("Helvetica", 9)
                c.setFillColor(colors.HexColor("#334155"))
                c.drawString(40, h - 78, subtitle)

            c.setFillColor(colors.black)

        def section_title(y, t):
            c.setFont("Helvetica-Bold", 10)
            c.setFillColor(colors.black)
            c.drawString(40, y, t)
            return y - 12

        def draw_table(y, rows, max_rows=12):
            # Encabezados estilo JIRA: Nombre | Incidencias | %
            c.setFont("Helvetica-Bold", 9)
            c.drawString(40, y, "Tabla de datos")
            y -= 14

            c.setFont("Helvetica-Bold", 8)
            c.setFillColor(colors.HexColor("#0f172a"))
            c.drawString(40, y, "Incidencias")
            c.drawString(380, y, "#")
            c.drawString(430, y, "%")
            c.setFillColor(colors.black)
            y -= 10
            c.line(40, y, w - 40, y)
            y -= 12

            c.setFont("Helvetica", 8)
            shown = rows[:max_rows]
            for name, n in shown:
                if y < 90:
                    c.showPage()
                    header(main_title, main_sub)
                    y = h - 110
                    y = section_title(y, current_section)
                    y = draw_table(y, rows, max_rows=max_rows)
                    return y

                c.drawString(40, y, (name or "")[:55])
                c.drawRightString(410, y, str(n))
                c.drawRightString(460, y, f"{_pct(n)}%")
                y -= 12

            if len(rows) > max_rows:
                c.setFillColor(colors.HexColor("#64748b"))
                c.drawString(40, y, f"(+ {len(rows) - max_rows} más)")
                c.setFillColor(colors.black)
                y -= 12

            return y

        def draw_pie(x, y, title, rows, max_slices=8):
            # Pie chart simple (top N + Otros)
            if not rows:
                return
            top = rows[:max_slices]
            others = sum(n for _, n in rows[max_slices:])
            labels = [name for name, _ in top]
            data = [n for _, n in top]
            if others:
                labels.append("Otros")
                data.append(others)

            d = Drawing(220, 160)
            pie = Pie()
            pie.x = 10
            pie.y = 10
            pie.width = 140
            pie.height = 140
            pie.data = data
            pie.labels = ["" for _ in labels]  # sin labels adentro
            pie.slices.strokeWidth = 0.3

            # leyenda manual
            d.add(pie)
            d.add(String(0, 150, title, fontName="Helvetica-Bold", fontSize=9))

            # Lista de etiquetas
            ly = 128
            for i, (lab, val) in enumerate(zip(labels, data)):
                if ly < 10:
                    break
                d.add(String(155, ly, f"{lab[:18]} ({_pct(val)}%)", fontName="Helvetica", fontSize=7))
                ly -= 12

            renderPDF.draw(d, c, x, y)

        main_title = "Informe - Pie Chart Report - Coop. Medalla - Sistema SOC"
        main_sub = "Informe de gráfico de tarta"

        header(main_title, main_sub)

        # Filtro
        y = h - 105
        c.setFont("Helvetica", 9)
        filtro_txt = "Filtro: Bitácora SOC"
        if date_from or date_to:
            filtro_txt += f" ({date_from or '…'} a {date_to or '…'})"
        c.drawString(40, y, filtro_txt)
        y -= 18

        # Sección Componentes
        current_section = "Componentes"
        y = section_title(y, "Gráfico")
        draw_pie(40, y - 160, "Componentes", comp_rows)
        y -= 180
        y = draw_table(y, comp_rows, max_rows=12)

        # Saltar página si no hay espacio
        if y < 170:
            c.showPage()
            header(main_title, main_sub)
            y = h - 110

        # Sección Asignados
        current_section = "Asignados"
        y = section_title(y, "Gráfico")
        draw_pie(40, y - 160, "Asignados", assg_rows)
        y -= 180
        y = draw_table(y, assg_rows, max_rows=12)

        # Página adicional: detalle (opcional)
        c.showPage()
        header("Bitácora SOC - Detalle", f"Total: {qs.count()} eventos")
        y = h - 110

        c.setFont("Helvetica-Bold", 8)
        c.drawString(40, y, "Código")
        c.drawString(110, y, "Fecha")
        c.drawString(165, y, "Tipo")
        c.drawString(215, y, "Sev")
        c.drawString(255, y, "Estado")
        c.drawString(315, y, "Componente")
        c.drawString(430, y, "Alerta")
        y -= 10
        c.line(40, y, w - 40, y)
        y -= 12
        c.setFont("Helvetica", 8)

        for ev in qs_export:
            if y < 60:
                c.showPage()
                header("Bitácora SOC - Detalle (cont.)")
                y = h - 110
                c.setFont("Helvetica", 8)
            c.drawString(40, y, (ev.codigo or "")[:12])
            c.drawString(110, y, str(ev.fecha or ""))
            c.drawString(165, y, (ev.tipo or "")[:10])
            c.drawString(215, y, (ev.severidad or "")[:10])
            c.drawString(255, y, (ev.estado or "")[:12])
            c.drawString(315, y, (ev.componente or "")[:20])
            c.drawString(430, y, (ev.alerta or "")[:35])
            y -= 11

        c.save()
        bio.seek(0)

        filename = f"informe_soc_{timezone.now().strftime('%Y%m%d_%H%M%S')}.pdf"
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
        # ✅ Política solicitada:
        # - Auditoría General: SOLO Jefe (superuser o grupo "Jefe").
        # - Analista: puede ver auditoría SOLO dentro del evento (cuando se pasa ?event=ID)
        #   y únicamente de eventos que le pertenecen (creado_por).
        u = self.request.user
        groups = set(u.groups.values_list("name", flat=True))
        is_boss = bool(u.is_superuser or ("Jefe" in groups))

        qs = super().get_queryset().select_related("event", "user")

        event_id = self.request.query_params.get("event")
        if event_id:
            try:
                qs = qs.filter(event_id=int(event_id))
            except Exception:
                qs = qs.none()

            # Analista: restringir a eventos propios
            if not is_boss:
                qs = qs.filter(event__creado_por=u)

        else:
            # Sin event => auditoría general
            if not is_boss:
                return qs.none()

        # --- filtros opcionales (para Jefe) ---
        action = (self.request.query_params.get("action") or "").strip()
        if action:
            qs = qs.filter(action__iexact=action)

        user_name = (self.request.query_params.get("user") or "").strip()
        if user_name:
            qs = qs.filter(user_name__iexact=user_name)

        q = (self.request.query_params.get("q") or "").strip()
        if q:
            qs = qs.filter(
                Q(changes__icontains=q)
                | Q(user_name__icontains=q)
                | Q(event__codigo__icontains=q)
                | Q(action__icontains=q)
            )

        date_from = (self.request.query_params.get("from") or "").strip()
        date_to = (self.request.query_params.get("to") or "").strip()
        if date_from:
            try:
                qs = qs.filter(when__date__gte=date_from)
            except Exception:
                pass
        if date_to:
            try:
                qs = qs.filter(when__date__lte=date_to)
            except Exception:
                pass

        # Perfil del actor (jefe/analista) — solo aplica para Jefe
        role = (self.request.query_params.get("role") or "").strip().lower()
        if role and is_boss:
            if role == "jefe":
                qs = qs.filter(Q(user__is_superuser=True) | Q(user__groups__name="Jefe"))
            elif role == "analista":
                qs = qs.filter(user__groups__name="Analista")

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
    except Exception:
        username = request.POST.get("username")
        password = request.POST.get("password")

    user = authenticate(request, username=username, password=password)
    if user:
        login(request, user)
        groups = list(user.groups.values_list("name", flat=True))
        return JsonResponse({
            "ok": True,
            "user": {
                "id": user.id,
                "username": user.username,
                "first_name": user.first_name,
                "last_name": user.last_name,
                "email": user.email,
                "groups": groups,
                "is_superuser": user.is_superuser,
            }
        })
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

    first_name = (u.first_name or "").strip()
    last_name = (u.last_name or "").strip()
    full_name = (f"{first_name} {last_name}").strip()

    # fallback: si no hay nombres cargados, usa username
    display_name = full_name if full_name else (u.username or "Usuario")

    # cargo institucional
    cargo = "Jefe SOC" if (u.is_superuser or "Jefe" in groups) else ("Analista SOC" if "Analista" in groups else "Usuario")

    return JsonResponse({
        "user": {
            "id": u.id,
            "username": u.username,
            "email": getattr(u, "email", ""),
            "first_name": first_name,
            "last_name": last_name,
            "full_name": full_name,
            "display_name": display_name,
            "cargo": cargo,
            "groups": groups,
            "is_superuser": u.is_superuser,
        }
    })



@require_http_methods(["GET"])
def lookups_view(request):
    qs = Lookup.objects.filter(is_active=True).order_by("key", "order", "value")
    data = {}
    for x in qs:
        data.setdefault(x.key, []).append(x.value)

    jira = AppSetting.objects.filter(key="jira_base_url").first()
    data["jira_base_url"] = jira.value if jira else ""
    return JsonResponse(data)


@csrf_exempt
@require_http_methods(["POST"])
def set_jira_base_url(request):
    if not request.user.is_authenticated:
        return JsonResponse({"error": "No autenticado"}, status=401)

    try:
        payload = json.loads(request.body.decode("utf-8"))
        url = (payload.get("jira_base_url", "") or "").strip()
    except Exception:
        return JsonResponse({"error": "JSON invalido"}, status=400)

    AppSetting.objects.update_or_create(
        key="jira_base_url",
        defaults={"value": url},
    )
    return JsonResponse({"ok": True})
