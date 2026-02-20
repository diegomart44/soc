import { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import type { EventRow, UserOption } from "@/lib/djangoApi";
import { apiListUsers, apiUpdateEvent } from "@/lib/djangoApi";

type Lookups = Record<string, string[]>;

type Props = {
  open: boolean;
  onClose: () => void;
  event: EventRow;
  onSaved?: (updated: EventRow) => void;
};

export default function EditEventModal({ open, onClose, event, onSaved }: Props) {
  const [form, setForm] = useState<Partial<EventRow>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>("");

  const [users, setUsers] = useState<UserOption[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);

  const [lookups, setLookups] = useState<Lookups>({});
  const [lookupsLoading, setLookupsLoading] = useState(false);

  // ✅ cargar usuarios para Responsable
  useEffect(() => {
    if (!open) return;
    let mounted = true;
    setUsersLoading(true);
    apiListUsers()
      .then((rows) => mounted && setUsers(rows || []))
      .finally(() => mounted && setUsersLoading(false));
    return () => {
      mounted = false;
    };
  }, [open]);

  // ✅ cargar lookups desde DB
  useEffect(() => {
    if (!open) return;
    let mounted = true;
    setLookupsLoading(true);
    fetch("/api/lookups/", { credentials: "include" })
      .then((r) => r.json())
      .then((data) => {
        const lk = data?.lookups || {};
        if (mounted) setLookups(lk);
      })
      .catch(() => mounted && setLookups({}))
      .finally(() => mounted && setLookupsLoading(false));
    return () => {
      mounted = false;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setError("");
    setSaving(false);

    setForm({
      fecha: event.fecha || "",
      ticket: event.ticket || "",
      responsable: event.responsable || "",
      tipo: event.tipo || "",
      severidad: event.severidad || "",
      estado: event.estado || "Abierto",
      componente: event.componente || "",
      fuente: event.fuente || "",
      area: event.area || "",
      ip_origen: event.ip_origen || "0.0.0.0",
      ip_destino: event.ip_destino || "0.0.0.0",
      geolocalizacion: event.geolocalizacion || "",
      reputacion: event.reputacion || "",
      alerta: event.alerta || "",
      descripcion: event.descripcion || "",
      seguimiento: event.seguimiento || "",
    });
  }, [open, event]);

  const canSave = useMemo(() => !!event?.id, [event]);

  const inputClass =
    "w-full bg-secondary border border-border rounded-md px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary";
  const selectClass = inputClass;
  const labelClass = "text-xs text-muted-foreground mb-1 block";

  const update = (field: keyof EventRow, value: any) => setForm((f) => ({ ...f, [field]: value }));

  const responsibleOptions = useMemo(() => {
    const copy = [...users];
    copy.sort((a, b) => {
      const ar = (a.role || "").includes("Analista") ? 0 : 1;
      const br = (b.role || "").includes("Analista") ? 0 : 1;
      if (ar !== br) return ar - br;
      return a.display_name.localeCompare(b.display_name);
    });
    return copy;
  }, [users]);

  const opt = (key: string, fallback: string[]) => {
    const arr = (lookups?.[key] || []) as string[];
    return arr.length ? arr : fallback;
  };

  if (!open) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSave) return;

    setSaving(true);
    setError("");

    try {
      const updated = await apiUpdateEvent(event.id, form);
      onSaved?.(updated);
      onClose();
    } catch (err: any) {
      setError(err?.message || "No se pudo guardar.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[9999] bg-black/60 flex items-center justify-center p-4">
      <div className="w-full max-w-4xl rounded-xl border border-border bg-card shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-border flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm text-muted-foreground">Editar evento</div>
            <div className="font-bold truncate">{event.codigo}</div>
          </div>

          <button
            onClick={onClose}
            className="rounded-md border border-border px-3 py-1 text-sm hover:bg-accent transition"
            type="button"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSave} className="p-5 space-y-6 max-h-[75vh] overflow-auto">
          {error && (
            <div className="rounded-md border border-red-500/40 bg-red-500/10 text-red-200 px-4 py-3 text-sm">
              {error}
            </div>
          )}

          {/* Información General */}
          <fieldset className="bg-card rounded-lg border border-border p-5 space-y-4">
            <legend className="text-sm font-semibold text-muted-foreground px-2">Información General</legend>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className={labelClass}>Fecha</label>
                <input type="date" value={(form.fecha as string) || ""} onChange={(e) => update("fecha", e.target.value)} className={inputClass} />
              </div>

              <div>
                <label className={labelClass}>Ticket</label>
                <input type="text" placeholder="JIRA-XXXX" value={(form.ticket as string) || ""} onChange={(e) => update("ticket", e.target.value)} className={inputClass} />
              </div>

              <div>
                <label className={labelClass}>Responsable</label>
                <select value={(form.responsable as string) || ""} onChange={(e) => update("responsable", e.target.value)} className={selectClass} disabled={usersLoading}>
                  <option value="">Seleccionar</option>
                  {responsibleOptions.map((u) => (
                    <option key={u.id} value={u.username}>
                      {u.display_name} ({u.username})
                    </option>
                  ))}
                </select>
                <div className="text-[11px] text-muted-foreground mt-1">Se guarda el <b>username</b>.</div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className={labelClass}>Tipo</label>
                <select value={(form.tipo as string) || ""} onChange={(e) => update("tipo", e.target.value)} className={selectClass}>
                  <option value="">Seleccionar</option>
                  {opt("tipo", ["Incidente", "Evento", "Vulnerabilidad", "Falso Positivo"]).map((v) => (
                    <option key={v} value={v}>{v}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className={labelClass}>Severidad</label>
                <select value={(form.severidad as string) || ""} onChange={(e) => update("severidad", e.target.value)} className={selectClass}>
                  <option value="">Seleccionar</option>
                  {opt("severidad", ["Crítica", "Alta", "Media", "Baja", "Informativa"]).map((v) => (
                    <option key={v} value={v}>{v}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className={labelClass}>Estado</label>
                <select value={(form.estado as string) || "Abierto"} onChange={(e) => update("estado", e.target.value)} className={selectClass}>
                  {opt("estado", ["Abierto", "En Progreso", "Escalado", "Cerrado"]).map((v) => (
                    <option key={v} value={v}>{v}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className={labelClass}>Componente</label>
                <select value={(form.componente as string) || ""} onChange={(e) => update("componente", e.target.value)} className={selectClass}>
                  <option value="">Seleccionar</option>
                  {opt("componente", ["SIEM", "Firewall", "Endpoint", "WAF", "IDS/IPS", "Proxy", "AD"]).map((v) => (
                    <option key={v} value={v}>{v}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className={labelClass}>Fuente</label>
                <select value={(form.fuente as string) || ""} onChange={(e) => update("fuente", e.target.value)} className={selectClass}>
                  <option value="">Seleccionar</option>
                  {opt("fuente", ["WAZUH", "SIEM", "WAF", "Snort", "Nessus", "EDR", "Proxy"]).map((v) => (
                    <option key={v} value={v}>{v}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className={labelClass}>Área</label>
                <select value={(form.area as string) || ""} onChange={(e) => update("area", e.target.value)} className={selectClass}>
                  <option value="">Seleccionar</option>
                  {opt("area", ["Seguridad de Red", "Aplicaciones Web", "Endpoints", "Redes", "Navegación"]).map((v) => (
                    <option key={v} value={v}>{v}</option>
                  ))}
                </select>
              </div>
            </div>
          </fieldset>

          {/* Red & Reputación */}
          <fieldset className="bg-card rounded-lg border border-border p-5 space-y-4">
            <legend className="text-sm font-semibold text-muted-foreground px-2">Red & Reputación</legend>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div>
                <label className={labelClass}>IP Origen</label>
                <input type="text" value={(form.ip_origen as string) || ""} onChange={(e) => update("ip_origen", e.target.value)} className={inputClass} />
              </div>
              <div>
                <label className={labelClass}>IP Destino</label>
                <input type="text" value={(form.ip_destino as string) || ""} onChange={(e) => update("ip_destino", e.target.value)} className={inputClass} />
              </div>
              <div>
                <label className={labelClass}>Geolocalización</label>
                <select value={(form.geolocalizacion as string) || ""} onChange={(e) => update("geolocalizacion", e.target.value)} className={selectClass}>
                  <option value="">Seleccionar</option>
                  {opt("geolocalizacion", ["Local", "Externo"]).map((v) => (
                    <option key={v} value={v}>{v}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelClass}>Reputación</label>
                <select value={(form.reputacion as string) || ""} onChange={(e) => update("reputacion", e.target.value)} className={selectClass}>
                  <option value="">Seleccionar</option>
                  {opt("reputacion", ["Normal", "Sospechosa", "Maliciosa"]).map((v) => (
                    <option key={v} value={v}>{v}</option>
                  ))}
                </select>
              </div>
            </div>
          </fieldset>

          {/* Detalles */}
          <fieldset className="bg-card rounded-lg border border-border p-5 space-y-4">
            <legend className="text-sm font-semibold text-muted-foreground px-2">Detalles</legend>

            <div>
              <label className={labelClass}>Alerta</label>
              <input type="text" value={(form.alerta as string) || ""} onChange={(e) => update("alerta", e.target.value)} className={inputClass} />
            </div>

            <div>
              <label className={labelClass}>Descripción</label>
              <textarea rows={3} value={(form.descripcion as string) || ""} onChange={(e) => update("descripcion", e.target.value)} className={inputClass} />
            </div>

            <div>
              <label className={labelClass}>Seguimiento</label>
              <textarea rows={3} value={(form.seguimiento as string) || ""} onChange={(e) => update("seguimiento", e.target.value)} className={inputClass} />
            </div>
          </fieldset>

          <div className="pt-2 flex justify-end gap-2">
            <button type="button" onClick={onClose} className="rounded-md border border-border bg-card px-4 py-2 text-sm hover:bg-accent transition" disabled={saving}>
              Cancelar
            </button>

            <button type="submit" disabled={saving} className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-60 inline-flex items-center gap-2">
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              Guardar cambios
            </button>
          </div>

          {lookupsLoading && (
            <div className="text-xs text-muted-foreground">Cargando Lookups...</div>
          )}
        </form>
      </div>
    </div>
  );
}
