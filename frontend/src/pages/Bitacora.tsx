import { useState, useMemo } from "react";
import { Link } from "react-router-dom";
import { useEvents } from "@/hooks/useEvents";
import { useAuth } from "@/hooks/useAuth";
import { Search, Filter, Plus, FileDown, FileSpreadsheet, Loader2 } from "lucide-react";

const SEVERITY_BADGE: Record<string, string> = {
  "Crítica": "bg-severity-critical",
  "Alta": "bg-severity-high",
  "Media": "bg-severity-medium",
  "Baja": "bg-severity-low",
  "Informativa": "bg-severity-info",
};

const STATUS_BADGE: Record<string, string> = {
  "Abierto": "bg-status-open",
  "En Progreso": "bg-status-in-progress",
  "Escalado": "bg-status-escalated",
  "Cerrado": "bg-status-closed",
};

export default function Bitacora() {
  const { user } = useAuth();
  const [search, setSearch] = useState("");
  const [tipoFilter, setTipoFilter] = useState("");
  const [severidadFilter, setSeveridadFilter] = useState("");
  const [estadoFilter, setEstadoFilter] = useState("");
  const [fechaFrom, setFechaFrom] = useState("");
  const [fechaTo, setFechaTo] = useState("");

  const { events, loading } = useEvents();

  const filtered = useMemo(() => {
    return events.filter((e) => {
      if (search && !Object.values(e).some((v) => String(v).toLowerCase().includes(search.toLowerCase()))) return false;
      if (tipoFilter && e.tipo !== tipoFilter) return false;
      if (severidadFilter && e.severidad !== severidadFilter) return false;
      if (estadoFilter && e.estado !== estadoFilter) return false;

      // ✅ filtro por fecha (YYYY-MM-DD)
      if (fechaFrom && String(e.fecha || "") < fechaFrom) return false;
      if (fechaTo && String(e.fecha || "") > fechaTo) return false;
      return true;
    });
  }, [events, search, tipoFilter, severidadFilter, estadoFilter, fechaFrom, fechaTo]);

  const selectClass = "bg-secondary border border-border text-foreground rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary";

  const boss = !!user && (user.is_superuser || (user.groups || []).includes("Jefe"));

  const buildQuery = () => {
    const p = new URLSearchParams();
    if (search) p.set("q", search);
    if (tipoFilter) p.set("tipo", tipoFilter);
    if (severidadFilter) p.set("severidad", severidadFilter);
    if (estadoFilter) p.set("estado", estadoFilter);
    if (fechaFrom) p.set("fecha_from", fechaFrom);
    if (fechaTo) p.set("fecha_to", fechaTo);
    const s = p.toString();
    return s ? `?${s}` : "";
  };

  const downloadExcel = () => {
    window.location.href = `/api/events/export-excel/${buildQuery()}`;
  };

  const downloadPdf = () => {
    window.location.href = `/api/events/export-pdf/${buildQuery()}`;
  };

  const jiraDashboard = "http://jira.medalla.coop.py:8080/secure/Dashboard.jspa";
  const jiraBrowse = (ticket: string) => {
    const t = (ticket || "").trim();
    if (/^[A-Z][A-Z0-9_]+-\d+$/i.test(t)) {
      return `http://jira.medalla.coop.py:8080/browse/${encodeURIComponent(t)}`;
    }
    return jiraDashboard;
  };

  if (loading) {
    return (
      <div className="p-6 flex items-center justify-center min-h-[50vh]">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Bitácora SOC</h1>
          <p className="text-muted-foreground text-sm">{filtered.length} eventos encontrados</p>
        </div>
        <div className="flex gap-2">
          {boss && (
            <>
              <button
                onClick={downloadExcel}
                className="bg-secondary text-secondary-foreground px-4 py-2 rounded-md text-sm font-medium flex items-center gap-2 hover:bg-accent transition-colors"
                title="Exporta la bitácora a Excel (requiere rol Jefe)"
              >
                <FileSpreadsheet className="w-4 h-4" /> Exportar Excel
              </button>
              <button
                onClick={downloadPdf}
                className="bg-secondary text-secondary-foreground px-4 py-2 rounded-md text-sm font-medium flex items-center gap-2 hover:bg-accent transition-colors"
                title="Exporta la bitácora a PDF (requiere rol Jefe)"
              >
                <FileDown className="w-4 h-4" /> Exportar PDF
              </button>
            </>
          )}
          <Link to="/nuevo-evento" className="bg-primary text-primary-foreground px-4 py-2 rounded-md text-sm font-medium flex items-center gap-2 hover:opacity-90 transition-opacity">
            <Plus className="w-4 h-4" /> Nuevo Evento
          </Link>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-card rounded-lg border border-border p-4">
        <div className="flex items-center gap-2 mb-3 text-sm text-muted-foreground">
          <Filter className="w-4 h-4" /> Filtros
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              placeholder="Buscar..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-secondary border border-border rounded-md pl-9 pr-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>
          <select value={tipoFilter} onChange={(e) => setTipoFilter(e.target.value)} className={selectClass}>
            <option value="">Tipo</option>
            <option>Incidente</option>
            <option>Evento</option>
            <option>Vulnerabilidad</option>
            <option>Falso Positivo</option>
          </select>
          <select value={severidadFilter} onChange={(e) => setSeveridadFilter(e.target.value)} className={selectClass}>
            <option value="">Severidad</option>
            <option>Crítica</option>
            <option>Alta</option>
            <option>Media</option>
            <option>Baja</option>
            <option>Informativa</option>
          </select>
          <select value={estadoFilter} onChange={(e) => setEstadoFilter(e.target.value)} className={selectClass}>
            <option value="">Estado</option>
            <option>Abierto</option>
            <option>En Progreso</option>
            <option>Escalado</option>
            <option>Cerrado</option>
          </select>

          <input
            type="date"
            value={fechaFrom}
            onChange={(e) => setFechaFrom(e.target.value)}
            className={selectClass}
            placeholder="Desde"
            title="Fecha desde"
          />

          <input
            type="date"
            value={fechaTo}
            onChange={(e) => setFechaTo(e.target.value)}
            className={selectClass}
            placeholder="Hasta"
            title="Fecha hasta"
          />
        </div>
      </div>

      {/* Table */}
      <div className="bg-card rounded-lg border border-border overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-muted-foreground">
              <th className="text-left py-3 px-4">Código</th>
              <th className="text-left py-3 px-4">Fecha</th>
              <th className="text-left py-3 px-4">Tipo</th>
              <th className="text-left py-3 px-4">Ticket</th>
              <th className="text-left py-3 px-4">Alerta</th>
              <th className="text-left py-3 px-4">Componente</th>
              <th className="text-left py-3 px-4">Severidad</th>
              <th className="text-left py-3 px-4">Estado</th>
              <th className="text-left py-3 px-4">IP Origen</th>
              <th className="text-left py-3 px-4">Responsable</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((e) => (
              <tr key={e.id} className="border-b border-border/50 hover:bg-accent/30 transition-colors">
                <td className="py-3 px-4">
                  <Link to={`/evento/${e.id}`} className="text-primary hover:underline font-mono text-xs">{e.codigo}</Link>
                </td>
                <td className="py-3 px-4 text-muted-foreground">{e.fecha}</td>
                <td className="py-3 px-4">{e.tipo}</td>
                <td className="py-3 px-4">
                  {e.ticket ? (
                    <a className="text-primary hover:underline" href={jiraBrowse(e.ticket)} target="_blank" rel="noreferrer">
                      {e.ticket}
                    </a>
                  ) : (
                    <a className="text-muted-foreground hover:underline" href={jiraDashboard} target="_blank" rel="noreferrer">
                      Abrir Jira
                    </a>
                  )}
                </td>
                <td className="py-3 px-4 max-w-[200px] truncate">{e.alerta}</td>
                <td className="py-3 px-4">{e.componente}</td>
                <td className="py-3 px-4">
                  <span className="inline-flex items-center gap-1.5 text-xs">
                    <span className={`w-2 h-2 rounded-full ${SEVERITY_BADGE[e.severidad] || "bg-muted"}`} />
                    {e.severidad}
                  </span>
                </td>
                <td className="py-3 px-4">
                  <span className={`px-2 py-1 rounded text-xs font-medium text-background ${STATUS_BADGE[e.estado] || "bg-muted"}`}>
                    {e.estado}
                  </span>
                </td>
                <td className="py-3 px-4 font-mono text-xs text-muted-foreground">{e.ip_origen || "—"}</td>
                <td className="py-3 px-4 text-muted-foreground">{e.responsable || "—"}</td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr><td colSpan={10} className="py-8 text-center text-muted-foreground">No se encontraron eventos</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
