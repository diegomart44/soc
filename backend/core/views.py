from django.shortcuts import render, redirect, get_object_or_404
from django.contrib.auth import authenticate, login, logout
from django.contrib.auth.decorators import login_required
from django.contrib import messages
from django.db.models import Q, Count
from django.core.paginator import Paginator
from django.http import HttpResponse
from django.utils import timezone

from .models import Event, Lookup, EventAudit
from .utils import is_boss, can_edit_event, audit_log, next_event_code, diff_event, ensure_groups, ROLE_BOSS

# ---------- AUTH ----------

def login_view(request):
    ensure_groups()

    if request.user.is_authenticated:
        return redirect("/")

    if request.method == "POST":
        username = request.POST.get("username","").strip()
        password = request.POST.get("password","").strip()
        user = authenticate(request, username=username, password=password)
        if user:
            login(request, user)
            return redirect("/")
        messages.error(request, "Usuario o contraseña inválidos.")

    return render(request, "login.html")

@login_required
def logout_view(request):
    logout(request)
    return redirect("/login/")


# ---------- HELPERS ----------

def options():
    def lk(kind):
        return list(Lookup.objects.filter(kind=kind, is_active=True).order_by("sort","value").values_list("value", flat=True))
    return {
        "TIPO": lk("TIPO") or ["INC","VUL","EVT","FP"],
        "SEVERIDAD": lk("SEVERIDAD") or ["Baja","Media","Alta","Crítica"],
        "ESTADO": lk("ESTADO") or ["Abierto","En seguimiento","Cerrado"],
        "CATEGORIA": lk("CATEGORIA") or [],
        "ACTIVIDAD": lk("ACTIVIDAD") or [],
    }

def save_from_post(ev: Event, request):
    p = request.POST
    ev.fecha = p.get("fecha") or ev.fecha
    ev.categoria = p.get("categoria","")
    ev.actividad = p.get("actividad","")
    ev.tipo = (p.get("tipo","") or ev.tipo).upper().strip()
    ev.incidente = p.get("incidente","")
    ev.componente = p.get("componente","")
    ev.responsable = p.get("responsable","")
    ev.equipo = p.get("equipo","")
    ev.evento_seguridad = p.get("evento_seguridad","")
    ev.severidad = p.get("severidad","")
    ev.geolocalizacion = p.get("geolocalizacion","")
    ev.ip_origen = p.get("ip_origen") or None
    ev.ip_destino = p.get("ip_destino") or None
    ev.reputacion = p.get("reputacion","")
    ev.descripcion = p.get("descripcion","")
    ev.estado = p.get("estado","")
    ev.responsable_areas = p.get("responsable_areas","")
    ev.fuente = p.get("fuente","")


# ---------- PAGES ----------

@login_required
def dashboard(request):
    total = Event.objects.count()
    abiertos = Event.objects.filter(estado__iexact="Abierto").count()
    criticos = Event.objects.filter(severidad__iexact="Crítica").count()

    # por mes (últimos 12 meses)
    now = timezone.localdate()
    start = now.replace(day=1)
    months = []
    cur = start
    for _ in range(12):
        months.append(cur)
        # retroceder 1 mes
        y = cur.year
        m = cur.month - 1
        if m == 0:
            m = 12
            y -= 1
        cur = cur.replace(year=y, month=m)

    month_counts = []
    for m in reversed(months):
        m2 = m.month + 1
        y2 = m.year
        if m2 == 13:
            m2 = 1
            y2 += 1
        end = m.replace(year=y2, month=m2)
        c = Event.objects.filter(fecha__gte=m, fecha__lt=end).count()
        month_counts.append({"label": m.strftime("%Y-%m"), "count": c})

    by_tipo = list(Event.objects.values("tipo").annotate(c=Count("id")).order_by("-c")[:8])
    by_sev = list(Event.objects.values("severidad").annotate(c=Count("id")).order_by("-c"))
    by_status = list(Event.objects.values("estado").annotate(c=Count("id")).order_by("-c"))

    return render(request, "dashboard.html", {
        "kpis": {"total": total, "open": abiertos, "critical": criticos},
        "chart_months": [{"month": r["label"], "count": r["count"]} for r in month_counts],
        "months_labels": [r["label"] for r in month_counts],
        "months_counts": [r["count"] for r in month_counts],
        "sev_labels": [r.get("severidad") or "Sin dato" for r in by_sev],
        "sev_counts": [r.get("c", 0) for r in by_sev],
        "status_labels": [r.get("estado") or "Sin dato" for r in by_status],
        "status_counts": [r.get("c", 0) for r in by_status],
        "top_types": [{"tipo": r.get("tipo") or "Sin dato", "count": r.get("c", 0)} for r in by_tipo],
        "is_boss": is_boss(request.user),
    })


@login_required
def bitacora(request):
    qs = Event.objects.all().order_by("-fecha", "-id")

    q = request.GET.get("q","").strip()
    tipo = request.GET.get("tipo","").strip()
    severidad = request.GET.get("severidad","").strip()
    estado = request.GET.get("estado","").strip()

    if q:
        qs = qs.filter(
            Q(event_code__icontains=q) |
            Q(incidente__icontains=q) |
            Q(descripcion__icontains=q) |
            Q(componente__icontains=q) |
            Q(responsable__icontains=q) |
            Q(ip_origen__icontains=q) |
            Q(ip_destino__icontains=q)
        )
    if tipo:
        qs = qs.filter(tipo__iexact=tipo)
    if severidad:
        qs = qs.filter(severidad__iexact=severidad)
    if estado:
        qs = qs.filter(estado__iexact=estado)

    paginator = Paginator(qs, 12)
    page = paginator.get_page(request.GET.get("page"))

    # querystring para paginación (sin 'page')
    qd = request.GET.copy()
    if 'page' in qd:
        qd.pop('page')
    querystring = qd.urlencode()

    return render(request, "bitacora.html", {
        "page_obj": page,
        "options": options(),
        "querystring": querystring,
        "is_boss": is_boss(request.user),
    })


@login_required
def event_detail(request, pk):
    ev = get_object_or_404(Event, pk=pk)
    return render(request, "event_detail.html", {
        "ev": ev,
        "can_edit": can_edit_event(request.user, ev),
        "estado_values": options().get("estado", []),
        "is_boss": is_boss(request.user),
    })


@login_required
def event_quick_estado(request, pk):
    """Actualización rápida (modal) para cambiar estado sin ir a la pantalla de edición completa."""
    ev = get_object_or_404(Event, pk=pk)
    if not can_edit_event(request.user, ev):
        messages.error(request, "⛔ No tenés permisos para modificar este evento.")
        return redirect(f"/eventos/{ev.id}/")

    if request.method != "POST":
        return redirect(f"/eventos/{ev.id}/")

    new_estado = (request.POST.get("estado") or "").strip()
    allowed = set(options().get("estado", []))
    if not new_estado or (allowed and new_estado not in allowed):
        messages.error(request, "Estado inválido.")
        return redirect(f"/eventos/{ev.id}/")

    before = Event.objects.get(pk=ev.pk)
    ev.estado = new_estado
    ev.updated_by = request.user
    ev.save(update_fields=["estado", "updated_by", "updated_at"])

    changes = diff_event(before, ev)
    if changes:
        audit_log(ev, "UPDATE", request, changes)

    messages.success(request, "✅ Estado actualizado.")
    return redirect(f"/eventos/{ev.id}/")


@login_required
def event_new(request):
    if request.method == "POST":
        ev = Event(created_by=request.user, updated_by=request.user)
        save_from_post(ev, request)
        if not ev.event_code:
            ev.event_code = next_event_code(ev.tipo)

        ev.save()
        audit_log(ev, "CREATE", request, {"created": True})
        messages.success(request, "✅ Evento creado.")
        return redirect(f"/eventos/{ev.id}/")

    ev = Event(fecha=timezone.localdate(), tipo="EVT", estado="Abierto")
    return render(request, "event_form.html", {
        "mode": "new",
        "ev": ev,
        "options": options(),
        "is_boss": is_boss(request.user),
    })


@login_required
def event_edit(request, pk):
    ev = get_object_or_404(Event, pk=pk)

    if not can_edit_event(request.user, ev):
        messages.error(request, "⛔ No tenés permisos para editar este evento.")
        return redirect(f"/eventos/{ev.id}/")

    if request.method == "POST":
        before = Event.objects.get(pk=ev.pk)
        save_from_post(ev, request)
        ev.updated_by = request.user
        ev.save()

        changes = diff_event(before, ev)
        if changes:
            audit_log(ev, "UPDATE", request, changes)

        messages.success(request, "✅ Evento actualizado.")
        return redirect(f"/eventos/{ev.id}/")

    return render(request, "event_form.html", {
        "mode": "edit",
        "ev": ev,
        "options": options(),
        "is_boss": is_boss(request.user),
    })


@login_required
def event_audit(request, pk):
    ev = get_object_or_404(Event, pk=pk)
    qs = ev.audits.select_related("user").order_by("-when")

    q = request.GET.get("q","").strip()
    action = request.GET.get("action","").strip()
    user = request.GET.get("user","").strip()
    date_from = request.GET.get("from","").strip()
    date_to = request.GET.get("to","").strip()

    if q:
        qs = qs.filter(changes__icontains=q)
    if action:
        qs = qs.filter(action__iexact=action)
    if user:
        qs = qs.filter(user__username__icontains=user)
    if date_from:
        qs = qs.filter(when__date__gte=date_from)
    if date_to:
        qs = qs.filter(when__date__lte=date_to)

    paginator = Paginator(qs, 25)
    page_obj = paginator.get_page(request.GET.get("page"))

    qd = request.GET.copy()
    if 'page' in qd:
        qd.pop('page')
    querystring = qd.urlencode()

    action_values = list(EventAudit.objects.values_list("action", flat=True).distinct().order_by("action"))

    return render(request, "event_audit.html", {
        "ev": ev,
        "page_obj": page_obj,
        "querystring": querystring,
        "action_values": action_values,
        "is_boss": is_boss(request.user),
    })



@login_required
def audit_global(request):
    if not is_boss(request.user):
        messages.error(request, "⛔ Acceso restringido: solo Jefe SOC.")
        return redirect("/dashboard/")

    qs = EventAudit.objects.select_related("event","user").order_by("-when")

    q = request.GET.get("q","").strip()
    event_code = request.GET.get("event","").strip()
    action = request.GET.get("action","").strip()
    user = request.GET.get("user","").strip()
    role = request.GET.get("role","").strip()
    date_from = request.GET.get("from","").strip()
    date_to = request.GET.get("to","").strip()

    if q:
        qs = qs.filter(changes__icontains=q)
    if event_code:
        qs = qs.filter(event__event_code__icontains=event_code)
    if action:
        qs = qs.filter(action__iexact=action)
    if user:
        qs = qs.filter(user__username__icontains=user)
    if role == "boss":
        qs = qs.filter(user__isnull=False).filter(
            Q(user__is_superuser=True) | Q(user__groups__name=ROLE_BOSS)
        )
    elif role == "analyst":
        qs = qs.filter(user__isnull=False).exclude(
            Q(user__is_superuser=True) | Q(user__groups__name=ROLE_BOSS)
        )
    if date_from:
        qs = qs.filter(when__date__gte=date_from)
    if date_to:
        qs = qs.filter(when__date__lte=date_to)

    paginator = Paginator(qs, 50)
    page_obj = paginator.get_page(request.GET.get("page"))

    qd = request.GET.copy()
    if 'page' in qd:
        qd.pop('page')
    querystring = qd.urlencode()

    action_values = list(EventAudit.objects.values_list("action", flat=True).distinct().order_by("action"))

    return render(request, "audit_global.html", {
        "page_obj": page_obj,
        "querystring": querystring,
        "action_values": action_values,
        "is_boss": True,
    })



# ---------- EXPORTS ----------

@login_required
def export_excel(request):
    import openpyxl
    from openpyxl.utils import get_column_letter

    qs = Event.objects.all().order_by("-fecha","-id")[:2000]

    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Bitacora"

    headers = [
        "Código","Fecha","Tipo","Severidad","Estado",
        "Incidente","Componente","Responsable","Equipo",
        "Evento de seguridad","Geo","IP Origen","IP Destino",
        "Reputación","Descripción","Responsable áreas","Fuente"
    ]
    ws.append(headers)

    for ev in qs:
        ws.append([
            ev.event_code, str(ev.fecha), ev.tipo, ev.severidad, ev.estado,
            ev.incidente, ev.componente, ev.responsable, ev.equipo,
            ev.evento_seguridad, ev.geolocalizacion, ev.ip_origen, ev.ip_destino,
            ev.reputacion, ev.descripcion, ev.responsable_areas, ev.fuente
        ])

    for col in range(1, len(headers)+1):
        ws.column_dimensions[get_column_letter(col)].width = 18

    resp = HttpResponse(content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
    resp["Content-Disposition"] = 'attachment; filename="bitacora_soc.xlsx"'
    wb.save(resp)
    return resp


@login_required
def export_pdf(request):
    """Export PDF estilo Jira (gráfico de tarta + tabla con %).

    Nota: no es un clon perfecto de Jira, pero mantiene la misma estructura visual.
    """
    import io
    from django.utils import timezone
    from django.db.models import Count
    from reportlab.lib.pagesizes import A4
    from reportlab.pdfgen import canvas
    from reportlab.lib import colors
    from reportlab.graphics.shapes import Drawing, String
    from reportlab.graphics.charts.piecharts import Pie
    from reportlab.graphics import renderPDF

    # filtros opcionales
    date_from = request.GET.get('from')
    date_to = request.GET.get('to')

    qs = Event.objects.all().order_by('-created_at')
    if date_from:
        qs = qs.filter(fecha__gte=date_from)
    if date_to:
        qs = qs.filter(fecha__lte=date_to)

    total = qs.count() or 1

    def _norm(v):
        v = (v or '').strip()
        return v if v else 'Sin dato'

    def _pct(n):
        return int(round((n / total) * 100.0))

    comp_rows = [(_norm(r['componente']), int(r['n'])) for r in qs.values('componente').annotate(n=Count('id')).order_by('-n')]
    assg_rows = [(_norm(r['responsable']), int(r['n'])) for r in qs.values('responsable').annotate(n=Count('id')).order_by('-n')]

    bio = io.BytesIO()
    c = canvas.Canvas(bio, pagesize=A4)
    w, h = A4

    def header(title, subtitle=''):
        c.setFont('Helvetica', 9)
        c.setFillColor(colors.black)
        c.drawString(40, h - 40, timezone.now().strftime('%d/%m/%y, %H:%M'))
        c.setFont('Helvetica-Bold', 12)
        c.drawString(40, h - 62, title)
        if subtitle:
            c.setFont('Helvetica', 9)
            c.setFillColor(colors.HexColor('#334155'))
            c.drawString(40, h - 78, subtitle)
            c.setFillColor(colors.black)

    def section_title(y, t):
        c.setFont('Helvetica-Bold', 10)
        c.drawString(40, y, t)
        return y - 12

    def draw_table(y, rows, max_rows=12):
        # estilo similar al PDF de Jira que pasaste
        c.setFont('Helvetica-Bold', 9)
        c.setFillColor(colors.HexColor('#111827'))
        c.drawString(54, y, 'Tabla de datos')
        y -= 16

        # encabezado tabla
        c.setStrokeColor(colors.HexColor('#e5e7eb'))
        c.setFillColor(colors.HexColor('#111827'))
        c.setFont('Helvetica-Bold', 8)
        c.drawString(54, y, 'Incidencias')
        c.drawRightString(w - 120, y, '#')
        c.drawRightString(w - 70, y, '%')
        y -= 8
        c.line(54, y, w - 54, y)
        y -= 14
        c.setFont('Helvetica', 8)

        shown = rows[:max_rows]
        for name, n in shown:
            if y < 90:
                c.showPage()
                header(main_title, main_sub)
                y = h - 150
            c.setFillColor(colors.HexColor('#111827'))
            c.drawString(54, y, (name or '')[:70])
            c.setFillColor(colors.HexColor('#1d4ed8'))  # azul como en el ejemplo
            c.drawRightString(w - 120, y, str(n))
            c.setFillColor(colors.HexColor('#111827'))
            c.drawRightString(w - 70, y, f"{_pct(n)}%")
            y -= 13

        if len(rows) > max_rows:
            c.setFillColor(colors.HexColor('#6b7280'))
            c.drawString(54, y, f"(+ {len(rows) - max_rows} más)")
            c.setFillColor(colors.HexColor('#111827'))
            y -= 12

        return y

    def draw_pie(x, y, title, rows, max_slices=8):
        if not rows:
            return
        top = rows[:max_slices]
        others = sum(n for _, n in rows[max_slices:])
        labels = [name for name, _ in top]
        data = [n for _, n in top]
        if others:
            labels.append('Otros')
            data.append(others)

        d = Drawing(520, 300)
        pie = Pie()
        pie.x = 130
        pie.y = 40
        pie.width = 220
        pie.height = 220
        pie.data = data
        # etiquetas a los costados con líder (parecido a Jira)
        pie.labels = [f"{lab} = {val}" for lab, val in zip(labels, data)]
        pie.simpleLabels = 0
        pie.sideLabels = 1
        pie.slices.strokeWidth = 0.25
        pie.slices.strokeColor = colors.HexColor('#ffffff')
        pie.labelRadius = 1.15
        pie.pointerLabelMode = 'LeftAndRight'
        pie.pointerLabelArrow = 8
        pie.pointerLabelText = 3
        pie.fontName = 'Helvetica'
        pie.fontSize = 8
        d.add(pie)
        d.add(String(54, 270, title, fontName='Helvetica-Bold', fontSize=10, fillColor=colors.HexColor('#111827')))

        renderPDF.draw(d, c, x, y)

    main_title = 'Pie Chart Report'
    main_sub = 'Coop. Medalla - Sistema SOC'

    def draw_page(title, rows):
        header(main_title, main_sub)
        # "Configurar" como en el ejemplo
        c.setStrokeColor(colors.HexColor('#d1d5db'))
        c.setFillColor(colors.white)
        c.roundRect(w - 130, h - 70, 80, 20, 6, stroke=1, fill=1)
        c.setFillColor(colors.HexColor('#111827'))
        c.setFont('Helvetica', 8)
        c.drawString(w - 112, h - 56, 'Configurar')

        y = h - 120
        c.setFont('Helvetica', 9)
        c.setFillColor(colors.HexColor('#111827'))
        filtro_txt = 'Filtro: Bitácora SOC'
        if date_from or date_to:
            filtro_txt += f" ({date_from or '…'} a {date_to or '…'})"
        c.drawString(54, y, filtro_txt)
        y -= 18

        # gráfico
        c.setFont('Helvetica-Bold', 9)
        c.drawString(54, y, 'Gráfico')
        y -= 8
        draw_pie(0, y - 320, title, rows)
        y -= 335
        draw_table(y, rows)

    draw_page('Componentes', comp_rows)
    c.showPage()
    draw_page('Asignados', assg_rows)

    c.save()

    resp = HttpResponse(bio.getvalue(), content_type='application/pdf')
    resp['Content-Disposition'] = f'attachment; filename="informe_soc_{timezone.now().strftime("%Y%m%d_%H%M%S")}.pdf"'
    return resp
