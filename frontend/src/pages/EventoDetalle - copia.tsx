import { useParams, Link, useNavigate } from "react-router-dom";
import { useEventById, useAuditLog } from "@/hooks/useEvents";
import { useAuth } from "@/hooks/useAuth";
import { ArrowLeft, FileDown, Loader2 } from "lucide-react";
import EditEventModal from "@/components/EditEventModal";
import { useMemo, useState } from "react";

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

export default function EventoDetalle() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();

  const { event, loading } = useEventById(id!);

  // ✅ FIX: audit siempre array para evitar crash (audit.length)
  const { audit = [] } = useAuditLog(event?.id);

  const [editOpen, setEditOpen] = useState(false);
  const [localEvent, setLocalEvent] = useState<any>(null);

  const ev = localEvent || event;

  const boss = useMemo(
    () => !!user && (user.is_superuser || (user.groups || []).includes("Jefe")),
    [user]
  );

  // ✅ FIX: permisos de edición vienen del backend (ev.can_edit)
  const canEdit = !!ev?.can_edit;

  const downloadPdf = () => {
    window.location.href = `/api/events/${ev.id}/pdf/`;
  };

  const jiraDashboard = "http://jira.medalla.coop.py:8080/secure/Dashboard.jspa";
  const jiraBrowse = (ticket: string) => {
    const t = (ticket || "").trim();
    if (/^[A-Z][A-Z0-9_]+-\d+$/i.test(t)) {
      return `http://jira.medalla.coop.py:8080/browse/${encodeURIComponent(t)}`;
    }
    return jiraDashboard;
  };

  const detail = (label: string, value: any) => (
    <div className="min-w-0">
      <span className="text-muted-foreground text-xs">{label}:</span>
      <span className="ml-2 text-sm break-words">{value || "—"}</span>
    </div>
  );

  if (loading) {
    return (
      <div className="p-6 flex items-center justify-center min-h-[50vh]">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!event) {
    return (
      <div className="p-6">
        <p className="text-muted-foreground">Evento no encontrado.</p>
        <Link to="/bitacora" className="text-primary hover:underline text-sm">
          Volver a Bitácora
        </Link>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      <button
        onClick={() => navigate(-1)}
        className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
      >
        <ArrowLeft className="w-4 h-4" /> Volver
      </button>

      <div className="bg-card rounded-lg border border-border p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-xl font-bold">{ev.codigo}</h1>

            <p className="text-sm text-muted-foreground">
              Ticket:{" "}
              {ev.ticket ? (
                <a
                  className="text-primary hover:underline"
                  href={jiraBrowse(ev.ticket)}
                  target="_blank"
                  rel="noreferrer"
                  title="Abrir en Jira"
                >
                  {ev.ticket}
                </a>
              ) : (
                <a
                  className="text-primary hover:underline"
                  href={jiraDashboard}
                  target="_blank"
                  rel="noreferrer"
                >
                  Abrir Jira
                </a>
              )}
            </p>
          </div>

          <div className="flex gap-2 flex-wrap justify-end">
            <span
              className={`px-3 py-1 rounded text-xs font-medium text-background ${
                SEVERITY_BADGE[ev.severidad] || "bg-muted"
              }`}
            >
              Severidad: {ev.severidad || "—"}
            </span>
            <span
              className={`px-3 py-1 rounded text-xs font-medium text-background ${
                STATUS_BADGE[ev.estado] || "bg-muted"
              }`}
            >
              {ev.estado || "—"}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
          {detail("Fecha", ev.fecha)}
          {detail("Tipo", ev.tipo)}
          {detail("Componente", ev.componente)}
          {detail("Fuente", ev.fuente)}
          {detail("IP Origen", ev.ip_origen)}
          {detail("IP Destino", ev.ip_destino)}
          {detail("Área", ev.area)}
          {detail("Responsable", ev.responsable)}
        </div>

        <div>
          <p className="text-xs text-muted-foreground mb-1">Descripción:</p>
          <p className="text-sm bg-secondary/50 rounded p-3 whitespace-pre-wrap break-words leading-relaxed">
            {ev.descripcion || "—"}
          </p>
        </div>

        <div>
          <p className="text-xs text-muted-foreground mb-1">Seguimiento:</p>
          <p className="text-sm bg-secondary/50 rounded p-3 whitespace-pre-wrap break-words leading-relaxed">
            {ev.seguimiento || "—"}
          </p>
        </div>

        <div className="flex gap-3 pt-2 flex-wrap">
          {boss && (
            <button
              onClick={downloadPdf}
              className="bg-secondary text-secondary-foreground px-4 py-2 rounded-md text-sm font-medium flex items-center gap-2 hover:bg-accent transition-colors"
            >
              <FileDown className="w-4 h-4" /> Descargar PDF
            </button>
          )}

          {/* ✅ Modal: abre acá mismo */}
          {canEdit && (
            <button
              onClick={() => setEditOpen(true)}
              className="bg-primary text-primary-foreground px-4 py-2 rounded-md text-sm font-medium hover:opacity-90 transition-opacity"
            >
              ✏️ Editar
            </button>
          )}
        </div>
      </div>

      {/* ✅ Render modal siempre, solo se ve cuando open=true */}
      {ev && (
        <EditEventModal
          open={editOpen}
          onClose={() => setEditOpen(false)}
          event={ev}
          onSaved={(updated) => setLocalEvent(updated)}
        />
      )}

      <div className="bg-card rounded-lg border border-border p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold">Auditoría del evento</h2>
          <span className="text-xs bg-primary/20 text-primary px-3 py-1 rounded-full">
            Total cambios: {audit.length}
          </span>
        </div>

        {audit.length === 0 ? (
          <p className="text-sm text-muted-foreground">Sin auditoría registrada para este evento.</p>
        ) : (
          <div className="space-y-4">
            {audit.map((a: any) => (
              <div key={a.id} className="bg-secondary/30 rounded-lg p-4 border border-border/50">
                <div className="flex items-center justify-between mb-3 gap-3">
                  <p className="text-sm text-muted-foreground min-w-0">
                    {new Date(a.when).toLocaleString("es-PY")} —{" "}
                    <span className="font-medium text-foreground">{a.user_name || "admin"}</span>
                  </p>
                  <span
                    className={`px-2 py-1 rounded text-xs font-medium text-background ${
                      a.action === "Creó" ? "bg-status-closed" : "bg-status-open"
                    }`}
                  >
                    {a.action}
                  </span>
                </div>

                <div className="text-sm space-y-1 whitespace-pre-wrap break-words leading-relaxed">
                  {(a.changes || "").split("\n").map((line: string, i: number) => {
                    const match = line.match(/^(.+?):\s*(.+?)\s*→\s*(.+)$/);
                    if (match) {
                      return (
                        <div key={i} className="break-words">
                          <span className="font-medium">{match[1]}:</span>{" "}
                          <span className="text-severity-critical break-words">{match[2]}</span> →{" "}
                          <span className="text-status-closed break-words">{match[3]}</span>
                        </div>
                      );
                    }
                    if (line.includes("CREATED")) {
                      return (
                        <div key={i} className="text-status-closed">
                          _: CREATED
                        </div>
                      );
                    }
                    return (
                      <div key={i} className="break-words">
                        {line}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}