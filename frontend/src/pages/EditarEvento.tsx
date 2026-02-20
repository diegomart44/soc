import { useEffect, useMemo, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useEventById, updateEvent } from "@/hooks/useEvents";
import { useAuth } from "@/hooks/useAuth";
import { ArrowLeft, Loader2 } from "lucide-react";

type Lookups = Record<string, any>;

export default function EditarEvento() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { event, loading } = useEventById(id!);

  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<Record<string, any> | null>(null);
  const [lookups, setLookups] = useState<Lookups>({});
  const [lookupLoading, setLookupLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string>("");

  // ✅ init form via effect (evita setState durante render)
  useEffect(() => {
    if (event && !form) setForm({ ...event });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event]);

  // ✅ cargar lookups para combobox
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        setLookupLoading(true);
        const r = await fetch("/api/lookups/", { credentials: "include" });
        const data = await r.json();
        if (mounted) setLookups(data || {});
      } catch {
        // no-op: usamos fallback
      } finally {
        if (mounted) setLookupLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const boss = useMemo(
    () => !!user && (user.is_superuser || (user.groups || []).includes("Jefe")),
    [user]
  );
  const analyst = useMemo(
    () => !!user && (user.groups || []).includes("Analista"),
    [user]
  );

  // ✅ alineado a backend: usamos can_edit si existe
  const canEdit = useMemo(() => {
    if (boss) return true;
    if (!analyst) return false;
    if (typeof (event as any)?.can_edit === "boolean") return !!(event as any).can_edit;
    // fallback seguro: si no viene can_edit, mejor no permitir
    return false;
  }, [boss, analyst, event]);

  const estados: string[] =
    (lookups?.ESTADO || lookups?.estado || [])?.length
      ? (lookups?.ESTADO || lookups?.estado)
      : ["Abierto", "En Progreso", "Escalado", "Cerrado"];

  const severidades: string[] =
    (lookups?.SEVERIDAD || lookups?.severidad || [])?.length
      ? (lookups?.SEVERIDAD || lookups?.severidad)
      : ["Crítica", "Alta", "Media", "Baja", "Informativa"];

  if (loading) {
    return (
      <div className="p-6 flex items-center justify-center min-h-[50vh]">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!event) {
    return <div className="p-6 text-muted-foreground">Evento no encontrado.</div>;
  }

  // ✅ si no puede editar, lo sacamos de esta pantalla
  if (!canEdit) {
    return (
      <div className="p-6 max-w-3xl space-y-3">
        <button
          onClick={() => navigate(-1)}
          className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> Volver
        </button>
        <div className="bg-card border border-border rounded-lg p-5">
          <h1 className="text-lg font-semibold mb-2">Acceso restringido</h1>
          <p className="text-sm text-muted-foreground">
            No tenés permisos para editar este evento. Podés visualizarlo desde el detalle.
          </p>
          <button
            onClick={() => navigate(`/evento/${id}`)}
            className="mt-4 bg-primary text-primary-foreground px-4 py-2 rounded-md text-sm font-medium hover:opacity-90"
          >
            Ir al detalle
          </button>
        </div>
      </div>
    );
  }

  if (!form) {
    return (
      <div className="p-6 flex items-center justify-center min-h-[30vh]">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
      </div>
    );
  }

  const update = (field: string, value: any) =>
    setForm((f: any) => ({ ...f, [field]: value }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    setErrorMsg("");
    setSaving(true);

    try {
      await updateEvent(id!, event, form);
      navigate(`/evento/${id}`);
    } catch (err: any) {
      // si backend devuelve 403, mostramos msg y volvemos
      const msg =
        err?.message ||
        "No se pudo guardar. Verificá permisos o conexión con el servidor.";
      setErrorMsg(msg);
      if (String(msg).includes("403")) {
        navigate(`/evento/${id}`);
      }
    } finally {
      setSaving(false);
    }
  };

  const inputClass =
    "w-full bg-secondary border border-border rounded-md px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary";
  const labelClass = "text-xs text-muted-foreground mb-1 block";

  return (
    <div className="p-6 max-w-4xl">
      <button
        onClick={() => navigate(-1)}
        className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground mb-4 transition-colors"
      >
        <ArrowLeft className="w-4 h-4" /> Volver
      </button>

      <h1 className="text-2xl font-bold mb-2">Editar Evento</h1>
      <p className="text-muted-foreground text-sm mb-6 font-mono">{event.codigo}</p>

      {errorMsg && (
        <div className="mb-4 bg-destructive/10 border border-destructive/30 text-destructive rounded-lg p-3 text-sm">
          {errorMsg}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        <fieldset className="bg-card rounded-lg border border-border p-5 space-y-4">
          <legend className="text-sm font-semibold text-muted-foreground px-2">
            Información General
          </legend>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className={labelClass}>Fecha</label>
              <input
                type="date"
                value={form.fecha || ""}
                onChange={(e) => update("fecha", e.target.value)}
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass}>Responsable</label>
              <input
                type="text"
                value={form.responsable || ""}
                onChange={(e) => update("responsable", e.target.value)}
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass}>
                Estado {lookupLoading ? "(cargando…)" : ""}
              </label>
              <select
                value={form.estado || ""}
                onChange={(e) => update("estado", e.target.value)}
                className={inputClass}
              >
                {estados.map((x) => (
                  <option key={x} value={x}>
                    {x}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className={labelClass}>
                Severidad {lookupLoading ? "(cargando…)" : ""}
              </label>
              <select
                value={form.severidad || ""}
                onChange={(e) => update("severidad", e.target.value)}
                className={inputClass}
              >
                {severidades.map((x) => (
                  <option key={x} value={x}>
                    {x}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>IP Origen</label>
              <input
                type="text"
                value={form.ip_origen || ""}
                onChange={(e) => update("ip_origen", e.target.value)}
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass}>IP Destino</label>
              <input
                type="text"
                value={form.ip_destino || ""}
                onChange={(e) => update("ip_destino", e.target.value)}
                className={inputClass}
              />
            </div>
          </div>
        </fieldset>

        <fieldset className="bg-card rounded-lg border border-border p-5 space-y-4">
          <legend className="text-sm font-semibold text-muted-foreground px-2">
            Detalles
          </legend>

          <div>
            <label className={labelClass}>Alerta</label>
            <input
              type="text"
              value={form.alerta || ""}
              onChange={(e) => update("alerta", e.target.value)}
              className={inputClass}
            />
          </div>

          <div>
            <label className={labelClass}>Descripción</label>
            <textarea
              value={form.descripcion || ""}
              onChange={(e) => update("descripcion", e.target.value)}
              rows={3}
              className={inputClass}
            />
          </div>

          <div>
            <label className={labelClass}>Seguimiento</label>
            <textarea
              value={form.seguimiento || ""}
              onChange={(e) => update("seguimiento", e.target.value)}
              rows={3}
              className={inputClass}
            />
          </div>
        </fieldset>

        <div className="flex gap-3">
          <button
            type="submit"
            disabled={saving}
            className="bg-primary text-primary-foreground px-6 py-2.5 rounded-md text-sm font-medium hover:opacity-90 transition-opacity flex items-center gap-2 disabled:opacity-50"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            Guardar Cambios
          </button>

          <button
            type="button"
            onClick={() => navigate(-1)}
            className="bg-secondary text-secondary-foreground px-6 py-2.5 rounded-md text-sm font-medium hover:bg-accent transition-colors"
          >
            Cancelar
          </button>
        </div>
      </form>
    </div>
  );
}