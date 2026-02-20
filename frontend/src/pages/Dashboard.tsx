import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { format } from "date-fns";
import { useEvents } from "@/hooks/useEvents";
import { useAuth } from "@/hooks/useAuth";
import { TrendingUp, AlertTriangle, CheckCircle, XOctagon, Loader2, FileDown, CalendarIcon, X } from "lucide-react";
import { ExportReportDialog } from "@/components/ExportReportDialog";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend } from "recharts";

const SEVERITY_COLORS: Record<string, string> = {
  "Crítica": "hsl(0, 85%, 55%)",
  "Alta": "hsl(25, 95%, 55%)",
  "Media": "hsl(45, 95%, 55%)",
  "Baja": "hsl(140, 60%, 45%)",
  "Informativa": "hsl(200, 70%, 55%)",
};

const STATUS_BADGE: Record<string, string> = {
  "Abierto": "bg-status-open",
  "En Progreso": "bg-status-in-progress",
  "Escalado": "bg-status-escalated",
  "Cerrado": "bg-status-closed",
};

const SEVERITY_BADGE: Record<string, string> = {
  "Crítica": "bg-severity-critical",
  "Alta": "bg-severity-high",
  "Media": "bg-severity-medium",
  "Baja": "bg-severity-low",
  "Informativa": "bg-severity-info",
};

const BAR_CHART_OPTIONS = [
  { value: "componente", label: "Componente" },
  { value: "responsable", label: "Responsable" },
  { value: "area", label: "Área" },
  { value: "fuente", label: "Fuente" },
  { value: "tipo", label: "Tipo" },
];

const PIE_CHART_OPTIONS = [
  { value: "severidad", label: "Severidad" },
  { value: "estado", label: "Estado" },
  { value: "tipo", label: "Tipo" },
  { value: "reputacion", label: "Reputación" },
];

export default function Dashboard() {
  const { events, loading } = useEvents();
  const { user } = useAuth();
  const [barGroupBy, setBarGroupBy] = useState("componente");
  const [pieGroupBy, setPieGroupBy] = useState("severidad");
  const [exportOpen, setExportOpen] = useState(false);
  const [dateFrom, setDateFrom] = useState<Date | undefined>();
  const [dateTo, setDateTo] = useState<Date | undefined>();

  const boss = !!user && (user.is_superuser || (user.groups || []).includes("Jefe"));

  const filteredEvents = useMemo(() => {
    return events.filter((e) => {
      const d = new Date(e.fecha);
      if (dateFrom && d < dateFrom) return false;
      if (dateTo) {
        const end = new Date(dateTo);
        end.setHours(23, 59, 59, 999);
        if (d > end) return false;
      }
      return true;
    });
  }, [events, dateFrom, dateTo]);

  const totalEvents = filteredEvents.length;
  const openEvents = filteredEvents.filter((e) => e.estado !== "Cerrado").length;
  const closedEvents = filteredEvents.filter((e) => e.estado === "Cerrado").length;
  const criticalActive = filteredEvents.filter((e) => e.severidad === "Crítica" && e.estado !== "Cerrado").length;

  const groupBy = (field: string, src = filteredEvents) => {
    const counts: Record<string, number> = {};
    src.forEach((e) => {
      const key = (e as any)[field] || "Sin asignar";
      counts[key] = (counts[key] || 0) + 1;
    });
    return Object.entries(counts).map(([name, value]) => ({ name, value }));
  };

  const barData = useMemo(() => groupBy(barGroupBy), [filteredEvents, barGroupBy]);
  const pieData = useMemo(() => groupBy(pieGroupBy), [filteredEvents, pieGroupBy]);

  const allGroups = useMemo(() => {
    const fields = [
      ...BAR_CHART_OPTIONS,
      ...PIE_CHART_OPTIONS.filter(o => !BAR_CHART_OPTIONS.some(b => b.value === o.value)),
    ];
    return fields.map((f) => ({ key: f.value, label: f.label, data: groupBy(f.value) }));
  }, [filteredEvents]);

  const recentEvents = filteredEvents.slice(0, 5);

  const stats = [
    { label: "Total Eventos", value: totalEvents, icon: TrendingUp, color: "text-primary" },
    { label: "Abiertos", value: openEvents, icon: AlertTriangle, color: "text-status-open" },
    { label: "Cerrados", value: closedEvents, icon: CheckCircle, color: "text-status-closed" },
    { label: "Críticos Activos", value: criticalActive, icon: XOctagon, color: "text-severity-critical" },
  ];

  const selectClass = "bg-secondary border border-border text-foreground rounded-md px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-primary";

  if (loading) {
    return (
      <div className="p-6 flex items-center justify-center min-h-[50vh]">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  const PIE_COLORS = ["hsl(175, 70%, 45%)", "hsl(0, 85%, 55%)", "hsl(25, 95%, 55%)", "hsl(45, 95%, 55%)", "hsl(140, 60%, 45%)", "hsl(200, 70%, 55%)", "hsl(270, 60%, 55%)"];

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Dashboard SOC</h1>
          <p className="text-muted-foreground text-sm">Resumen operativo del Centro de Operaciones de Seguridad</p>
        </div>
        {boss && (
          <button
            onClick={() => setExportOpen(true)}
            className="bg-secondary text-secondary-foreground px-4 py-2 rounded-md text-sm font-medium flex items-center gap-2 hover:bg-accent transition-colors"
            title="Exportar reporte PDF (solo Jefe)"
          >
            <FileDown className="w-4 h-4" /> Exportar PDF
          </button>
        )}
      </div>

      {/* Date range filter */}
      <div className="bg-card rounded-lg border border-border p-4 flex flex-wrap items-center gap-3">
        <span className="text-sm text-muted-foreground font-medium">Rango de fechas:</span>
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="outline" size="sm" className={cn("w-[160px] justify-start text-left font-normal", !dateFrom && "text-muted-foreground")}>
              <CalendarIcon className="mr-2 h-4 w-4" />
              {dateFrom ? format(dateFrom, "dd/MM/yyyy") : "Desde"}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-0" align="start">
            <Calendar mode="single" selected={dateFrom} onSelect={setDateFrom} initialFocus className={cn("p-3 pointer-events-auto")} />
          </PopoverContent>
        </Popover>
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="outline" size="sm" className={cn("w-[160px] justify-start text-left font-normal", !dateTo && "text-muted-foreground")}>
              <CalendarIcon className="mr-2 h-4 w-4" />
              {dateTo ? format(dateTo, "dd/MM/yyyy") : "Hasta"}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-0" align="start">
            <Calendar mode="single" selected={dateTo} onSelect={setDateTo} initialFocus className={cn("p-3 pointer-events-auto")} />
          </PopoverContent>
        </Popover>
        {(dateFrom || dateTo) && (
          <Button variant="ghost" size="sm" onClick={() => { setDateFrom(undefined); setDateTo(undefined); }} className="text-muted-foreground">
            <X className="w-4 h-4 mr-1" /> Limpiar
          </Button>
        )}
        <span className="text-xs text-muted-foreground ml-auto">{filteredEvents.length} de {events.length} eventos</span>
      </div>

      {boss && (
        <ExportReportDialog
          open={exportOpen}
          onOpenChange={setExportOpen}
          events={filteredEvents}
          groups={allGroups}
        />
      )}

      {/* Stats */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((s) => (
          <div key={s.label} className="bg-card rounded-lg border border-border p-5 flex items-center justify-between">
            <div>
              <p className="text-sm text-muted-foreground">{s.label}</p>
              <p className="text-3xl font-bold mt-1">{s.value}</p>
            </div>
            <s.icon className={`w-8 h-8 ${s.color} opacity-70`} />
          </div>
        ))}
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-card rounded-lg border border-border p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-primary" /> Por {BAR_CHART_OPTIONS.find(o => o.value === barGroupBy)?.label}
            </h3>
            <select value={barGroupBy} onChange={(e) => setBarGroupBy(e.target.value)} className={selectClass}>
              {BAR_CHART_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </div>
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={barData}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(220, 15%, 20%)" />
              <XAxis dataKey="name" tick={{ fill: "hsl(210, 20%, 70%)", fontSize: 12 }} />
              <YAxis tick={{ fill: "hsl(210, 20%, 70%)", fontSize: 12 }} />
              <Tooltip contentStyle={{ backgroundColor: "hsl(220, 25%, 13%)", border: "1px solid hsl(220, 15%, 20%)", color: "hsl(210, 20%, 90%)" }} />
              <Bar dataKey="value" fill="hsl(175, 70%, 45%)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="bg-card rounded-lg border border-border p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold">Por {PIE_CHART_OPTIONS.find(o => o.value === pieGroupBy)?.label}</h3>
            <select value={pieGroupBy} onChange={(e) => setPieGroupBy(e.target.value)} className={selectClass}>
              {PIE_CHART_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </div>
          <ResponsiveContainer width="100%" height={280}>
            <PieChart>
              <Pie data={pieData} cx="50%" cy="50%" innerRadius={60} outerRadius={100} dataKey="value" nameKey="name" label>
                {pieData.map((entry, i) => (
                  <Cell key={entry.name} fill={pieGroupBy === "severidad" ? (SEVERITY_COLORS[entry.name] || PIE_COLORS[i % PIE_COLORS.length]) : PIE_COLORS[i % PIE_COLORS.length]} />
                ))}
              </Pie>
              <Legend formatter={(value) => <span style={{ color: "hsl(210, 20%, 80%)", fontSize: 12 }}>{value}</span>} />
              <Tooltip contentStyle={{ backgroundColor: "hsl(220, 25%, 13%)", border: "1px solid hsl(220, 15%, 20%)", color: "hsl(210, 20%, 90%)" }} />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Recent events table */}
      <div className="bg-card rounded-lg border border-border p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold">Últimos Eventos</h3>
          <Link to="/bitacora" className="text-primary text-sm hover:underline">Ver todos →</Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-muted-foreground">
                <th className="text-left py-3 px-2">Código</th>
                <th className="text-left py-3 px-2">Fecha</th>
                <th className="text-left py-3 px-2">Alerta</th>
                <th className="text-left py-3 px-2">Severidad</th>
                <th className="text-left py-3 px-2">Estado</th>
                <th className="text-left py-3 px-2">Responsable</th>
              </tr>
            </thead>
            <tbody>
              {recentEvents.map((e) => (
                <tr key={e.id} className="border-b border-border/50 hover:bg-accent/30 transition-colors">
                  <td className="py-3 px-2">
                    <Link to={`/evento/${e.id}`} className="text-primary hover:underline font-mono text-xs">{e.codigo}</Link>
                  </td>
                  <td className="py-3 px-2 text-muted-foreground">{e.fecha}</td>
                  <td className="py-3 px-2">{e.alerta}</td>
                  <td className="py-3 px-2">
                    <span className="inline-flex items-center gap-1.5 text-xs">
                      <span className={`w-2 h-2 rounded-full ${SEVERITY_BADGE[e.severidad] || "bg-muted"}`} />
                      {e.severidad}
                    </span>
                  </td>
                  <td className="py-3 px-2">
                    <span className={`px-2 py-1 rounded text-xs font-medium text-background ${STATUS_BADGE[e.estado] || "bg-muted"}`}>
                      {e.estado}
                    </span>
                  </td>
                  <td className="py-3 px-2 text-muted-foreground">{e.responsable || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
