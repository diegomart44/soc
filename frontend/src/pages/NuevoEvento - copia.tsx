import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { addEvent, generateCodigo } from "@/hooks/useEvents";
import { useAuth } from "@/hooks/useAuth";
import { ArrowLeft, Loader2 } from "lucide-react";

export default function NuevoEvento() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [saving, setSaving] = useState(false);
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.tipo || !user) return;
    setSaving(true);
    const tipoCode =
      form.tipo === "Incidente" ? "INC" :
      form.tipo === "Vulnerabilidad" ? "VUL" :
      form.tipo === "Falso Positivo" ? "FP" :
      "EVT";
    const codigo = await generateCodigo(tipoCode);
    await addEvent({ ...form, codigo });
    navigate("/bitacora");
  };

  const inputClass = "w-full bg-secondary border border-border rounded-md px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary";
  const selectClass = inputClass;
  const labelClass = "text-xs text-muted-foreground mb-1 block";

  return (
    <div className="p-6 max-w-4xl">
      <button onClick={() => navigate(-1)} className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground mb-4 transition-colors">
        <ArrowLeft className="w-4 h-4" /> Volver
      </button>
      <h1 className="text-2xl font-bold mb-6">Nuevo Evento</h1>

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
              <input type="text" value={form.responsable} onChange={(e) => update("responsable", e.target.value)} className={inputClass} />
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className={labelClass}>Tipo *</label>
              <select value={form.tipo} onChange={(e) => update("tipo", e.target.value)} className={selectClass} required>
                <option value="">Seleccionar</option>
                <option>Incidente</option>
                <option>Evento</option>
                <option>Vulnerabilidad</option>
                <option>Falso Positivo</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Severidad</label>
              <select value={form.severidad} onChange={(e) => update("severidad", e.target.value)} className={selectClass}>
                <option value="">Seleccionar</option>
                <option>Crítica</option>
                <option>Alta</option>
                <option>Media</option>
                <option>Baja</option>
                <option>Informativa</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Estado</label>
              <select value={form.estado} onChange={(e) => update("estado", e.target.value)} className={selectClass}>
                <option>Abierto</option>
                <option>En Progreso</option>
                <option>Escalado</option>
                <option>Cerrado</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className={labelClass}>Componente</label>
              <select value={form.componente} onChange={(e) => update("componente", e.target.value)} className={selectClass}>
                <option value="">Seleccionar</option>
                <option>Firewall</option>
                <option>SIEM</option>
                <option>Endpoint</option>
                <option>IDS/IPS</option>
                <option>WAF</option>
                <option>Proxy</option>
                <option>AD</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Fuente</label>
              <select value={form.fuente} onChange={(e) => update("fuente", e.target.value)} className={selectClass}>
                <option value="">Seleccionar</option>
                <option>SIEM</option>
                <option>WAZUH</option>
                <option>WAF</option>
                <option>Snort</option>
                <option>Nessus</option>
                <option>EDR</option>
                <option>Proxy</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Área</label>
              <select value={form.area} onChange={(e) => update("area", e.target.value)} className={selectClass}>
                <option value="">Seleccionar</option>
                <option>Seguridad de Red</option>
                <option>Aplicaciones Web</option>
                <option>Endpoints</option>
                <option>Redes</option>
                <option>Navegación</option>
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
                <option>Local</option>
                <option>Externo</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Reputación</label>
              <select value={form.reputacion} onChange={(e) => update("reputacion", e.target.value)} className={selectClass}>
                <option value="">Seleccionar</option>
                <option>Normal</option>
                <option>Sospechosa</option>
                <option>Maliciosa</option>
              </select>
            </div>
          </div>
        </fieldset>

        {/* Detalles */}
        <fieldset className="bg-card rounded-lg border border-border p-5 space-y-4">
          <legend className="text-sm font-semibold text-muted-foreground px-2">Detalles</legend>
          <div>
            <label className={labelClass}>Alerta</label>
            <input type="text" value={form.alerta} onChange={(e) => update("alerta", e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Descripción</label>
            <textarea value={form.descripcion} onChange={(e) => update("descripcion", e.target.value)} rows={3} className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Seguimiento</label>
            <textarea value={form.seguimiento} onChange={(e) => update("seguimiento", e.target.value)} rows={3} className={inputClass} />
          </div>
        </fieldset>

        <div className="flex gap-3">
          <button type="submit" disabled={saving} className="bg-primary text-primary-foreground px-6 py-2.5 rounded-md text-sm font-medium hover:opacity-90 transition-opacity flex items-center gap-2 disabled:opacity-50">
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            Guardar
          </button>
          <button type="button" onClick={() => navigate(-1)} className="bg-secondary text-secondary-foreground px-6 py-2.5 rounded-md text-sm font-medium hover:bg-accent transition-colors">
            Cancelar
          </button>
        </div>
      </form>
    </div>
  );
}
