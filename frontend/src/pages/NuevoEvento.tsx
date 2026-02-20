import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { addEvent, generateCodigo } from "@/hooks/useEvents";
import { useAuth } from "@/hooks/useAuth";
import { ArrowLeft, Loader2 } from "lucide-react";
import { apiListUsers, type UserOption } from "@/lib/djangoApi";

type Lookups = Record<string, string[]>;

export default function NuevoEvento() {
  const navigate = useNavigate();
  const { user } = useAuth();

  const [saving, setSaving] = useState(false);
  const [users, setUsers] = useState<UserOption[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);

  const [lookups, setLookups] = useState<Lookups>({});
  const [lookupsLoading, setLookupsLoading] = useState(false);

  const [form, setForm] = useState({
    fecha: new Date().toISOString().split("T")[0],
    ticket: "",
    responsable: "",
    tipo: "",
    severidad: "",
    estado: "Abierto",
    componente: "",
    fuente: "",
    area: "",
    ip_origen: "0.0.0.0",
    ip_destino: "0.0.0.0",
    geolocalizacion: "",
    reputacion: "",
    alerta: "",
    descripcion: "",
    seguimiento: "",
  });

  const update = (field: string, value: string) => setForm((f) => ({ ...f, [field]: value }));

  // ✅ usuarios (responsable)
  useEffect(() => {
    let mounted = true;
    setUsersLoading(true);
    apiListUsers()
      .then((rows) => mounted && setUsers(rows || []))
      .finally(() => mounted && setUsersLoading(false));
    return () => {
      mounted = false;
    };
  }, []);

  // ✅ lookups desde DB (para combos)
  useEffect(() => {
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
  }, []);

  const opt = (key: string, fallback: string[]) => {
    const arr = (lookups?.[key] || []) as string[];
    return arr.length ? arr : fallback;
  };

  const responsibleOptions = useMemo(() => {
    // orden: Analistas primero, luego resto
    const copy = [...users];
    copy.sort((a, b) => {
      const ar = (a.role || "").includes("Analista") ? 0 : 1;
      const br = (b.role || "").includes("Analista") ? 0 : 1;
      if (ar !== br) return ar - br;
      return a.display_name.localeCompare(b.display_name);
    });
    return copy;
  }, [users]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.tipo || !user) return;

    setSaving(true);
    try {
      const tipoCode =
        form.tipo === "Incidente" ? "INC" :
        form.tipo === "Vulnerabilidad" ? "VUL" :
        form.tipo === "Falso Positivo" ? "FP" :
        "EVT";

      const codigo = await generateCodigo(tipoCode);
      await addEvent({ ...form, codigo });
      navigate("/bitacora");
    } finally {
      setSaving(false);
    }
  };

  const inputClass = "w-full bg-secondary border border-border rounded-md px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary";
  const selectClass = inputClass;
  const labelClass = "text-xs text-muted-foreground mb-1 block";

  return (
    <div className="p-6 max-w-4xl">
      <button onClick={() => navigate(-1)} className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground mb-4 transition-colors">
        <ArrowLeft className="w-4 h-4" /> Volver
      </button>
      <h1 className="text-2xl font-bold mb-1">Nuevo Evento</h1>
      <p className="text-sm text-muted-foreground mb-6">
        Completar datos del evento (los combos se alimentan de <b>Lookups</b> en la base de datos).
      </p>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Información General */}
        <fieldset className="bg-card rounded-lg border border-border p-5 space-y-4">
          <legend className="text-sm font-semibold text-muted-foreground px-2">Información General</legend>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className={labelClass}>Fecha</label>
              <input type="date" value={form.fecha} onChange={(e) => update("fecha", e.target.value)} className={inputClass} />
            </div>

            <div>
              <label className={labelClass}>Ticket</label>
              <input type="text" placeholder="JIRA-XXXX" value={form.ticket} onChange={(e) => update("ticket", e.target.value)} className={inputClass} />
            </div>

            <div>
              <label className={labelClass}>Responsable</label>
              <select value={form.responsable} onChange={(e) => update("responsable", e.target.value)} className={selectClass} disabled={usersLoading}>
                <option value="">Seleccionar</option>
                {responsibleOptions.map((u) => (
                  <option key={u.id} value={u.username}>
                    {u.display_name} ({u.username})
                  </option>
                ))}
              </select>
              <div className="text-[11px] text-muted-foreground mt-1">
                Se guarda el <b>username</b> (ideal para auditoría).
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className={labelClass}>Tipo *</label>
              <select value={form.tipo} onChange={(e) => update("tipo", e.target.value)} className={selectClass} required>
                <option value="">Seleccionar</option>
                {opt("tipo", ["Incidente", "Evento", "Vulnerabilidad", "Falso Positivo"]).map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>Severidad</label>
              <select value={form.severidad} onChange={(e) => update("severidad", e.target.value)} className={selectClass}>
                <option value="">Seleccionar</option>
                {opt("severidad", ["Crítica", "Alta", "Media", "Baja", "Informativa"]).map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>Estado</label>
              <select value={form.estado} onChange={(e) => update("estado", e.target.value)} className={selectClass}>
                {opt("estado", ["Abierto", "En Progreso", "Escalado", "Cerrado"]).map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className={labelClass}>Componente</label>
              <select value={form.componente} onChange={(e) => update("componente", e.target.value)} className={selectClass}>
                <option value="">Seleccionar</option>
                {opt("componente", ["SIEM", "Firewall", "Endpoint", "WAF", "IDS/IPS", "Proxy", "AD"]).map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>Fuente</label>
              <select value={form.fuente} onChange={(e) => update("fuente", e.target.value)} className={selectClass}>
                <option value="">Seleccionar</option>
                {opt("fuente", ["WAZUH", "SIEM", "WAF", "Snort", "Nessus", "EDR", "Proxy"]).map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>Área</label>
              <select value={form.area} onChange={(e) => update("area", e.target.value)} className={selectClass}>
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
              <input type="text" value={form.ip_origen} onChange={(e) => update("ip_origen", e.target.value)} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>IP Destino</label>
              <input type="text" value={form.ip_destino} onChange={(e) => update("ip_destino", e.target.value)} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Geolocalización</label>
              <select value={form.geolocalizacion} onChange={(e) => update("geolocalizacion", e.target.value)} className={selectClass}>
                <option value="">Seleccionar</option>
                {opt("geolocalizacion", ["Local", "Externo"]).map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Reputación</label>
              <select value={form.reputacion} onChange={(e) => update("reputacion", e.target.value)} className={selectClass}>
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
            <label className={labelClass}>Alerta *</label>
            <input type="text" value={form.alerta} onChange={(e) => update("alerta", e.target.value)} className={inputClass} required />
          </div>

          <div>
            <label className={labelClass}>Descripción</label>
            <textarea rows={3} value={form.descripcion} onChange={(e) => update("descripcion", e.target.value)} className={inputClass} />
          </div>

          <div>
            <label className={labelClass}>Seguimiento</label>
            <textarea rows={3} value={form.seguimiento} onChange={(e) => update("seguimiento", e.target.value)} className={inputClass} />
          </div>
        </fieldset>

        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => navigate(-1)} className="rounded-md border border-border bg-card px-4 py-2 text-sm hover:bg-accent transition" disabled={saving}>
            Cancelar
          </button>
          <button type="submit" disabled={saving} className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-60 inline-flex items-center gap-2">
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            Guardar
          </button>
        </div>

        {lookupsLoading && (
          <div className="text-xs text-muted-foreground">
            Cargando Lookups...
          </div>
        )}
      </form>
    </div>
  );
}
