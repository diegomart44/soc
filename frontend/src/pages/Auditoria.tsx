import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useAuditLog } from "@/hooks/useEvents";
import { useAuth } from "@/hooks/useAuth";
import { Loader2, Search, Filter, X } from "lucide-react";

const ACTION_BADGE: Record<string, string> = {
  "Creó": "bg-status-closed",
  "Editó": "bg-status-open",
};

function isBossUser(user: any): boolean {
  const groups: string[] = user?.groups || [];
  return !!user && (user.is_superuser || groups.includes("Jefe"));
}

function parseChanges(changes: string) {
  const rows: Array<{ field: string; oldValue: string; newValue: string }> = [];
  for (const raw of (changes || "").split("\n")) {
    const line = raw.trim();
    const m = line.match(/^(.+?):\s*(.+?)\s*→\s*(.+)$/);
    if (m) rows.push({ field: m[1].trim(), oldValue: m[2].trim(), newValue: m[3].trim() });
  }
  return rows;
}

function summarizeChanges(changes: string, maxLen = 90) {
  const rows = parseChanges(changes);
  if (rows.length > 0) {
    const first = `${rows[0].field}: ${rows[0].oldValue} → ${rows[0].newValue}`;
    return first.length > maxLen ? first.slice(0, maxLen) + "…" : first;
  }
  const text = (changes || "").replace(/\s+/g, " ").trim();
  if (!text) return "—";
  return text.length > maxLen ? text.slice(0, maxLen) + "…" : text;
}

function ChangesModal({
  open,
  onClose,
  title,
  changes,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  changes: string;
}) {
  if (!open) return null;
  const rows = parseChanges(changes);
  return (
    <div className="fixed inset-0 z-[9999] bg-black/60 flex items-center justify-center p-4">
      <div className="w-full max-w-3xl rounded-xl border border-border bg-card shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-border flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm text-muted-foreground">Cambios</div>
            <div className="font-bold truncate">{title}</div>
          </div>
          <button onClick={onClose} className="rounded-md border border-border px-3 py-1 text-sm hover:bg-accent transition">
            ✕
          </button>
        </div>

        <div className="p-5">
          {rows.length > 0 ? (
            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-muted-foreground">
                    <th className="text-left py-2 px-3">Campo</th>
                    <th className="text-left py-2 px-3">Antes</th>
                    <th className="text-left py-2 px-3">Después</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, idx) => (
                    <tr key={idx} className="border-b border-border/50 last:border-b-0">
                      <td className="py-2 px-3 font-medium whitespace-nowrap">{r.field}</td>
                      <td className="py-2 px-3 text-severity-critical break-words">{r.oldValue || "—"}</td>
                      <td className="py-2 px-3 text-status-closed break-words">{r.newValue || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <pre className="text-sm whitespace-pre-wrap break-words bg-secondary/30 border border-border rounded-lg p-4">
              {changes || "—"}
            </pre>
          )}
        </div>

        <div className="px-5 py-4 border-t border-border flex justify-end">
          <button onClick={onClose} className="rounded-md border border-border bg-card px-4 py-2 text-sm hover:bg-accent transition">
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}

export default function Auditoria() {
  const { user } = useAuth();
  const isBoss = isBossUser(user);
  const { audit, loading } = useAuditLog();

  const [q, setQ] = useState("");
  const [action, setAction] = useState("");
  const [actor, setActor] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [selected, setSelected] = useState<{ title: string; changes: string } | null>(null);

  const users = useMemo(() => {
    const set = new Set<string>();
    for (const a of audit) if (a.user_name) set.add(a.user_name);
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [audit]);

  const filtered = useMemo(() => {
    const qlow = q.trim().toLowerCase();
    const fromTs = from ? new Date(from + "T00:00:00").getTime() : null;
    const toTs = to ? new Date(to + "T23:59:59").getTime() : null;

    return audit.filter((a) => {
      if (action && a.action !== action) return false;
      if (actor && (a.user_name || "") !== actor) return false;

      const whenTs = new Date(a.when).getTime();
      if (fromTs && whenTs < fromTs) return false;
      if (toTs && whenTs > toTs) return false;

      if (qlow) {
        const hay = `${a.event_code} ${a.action} ${a.user_name} ${a.changes}`.toLowerCase();
        if (!hay.includes(qlow)) return false;
      }
      return true;
    });
  }, [audit, action, actor, from, q, to]);

  if (!isBoss) {
    return (
      <div className="p-6">
        <h1 className="text-2xl font-bold mb-2">Auditoría</h1>
        <p className="text-muted-foreground">
          No tenés permisos para ver la <b>Auditoría General</b>. Podés ver la auditoría dentro de cada evento.
        </p>
        <div className="mt-4">
          <Link to="/bitacora" className="text-primary hover:underline">Volver a Bitácora</Link>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="p-6 flex items-center justify-center min-h-[50vh]">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  const selectClass = "bg-secondary border border-border text-foreground rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary";

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Auditoría General</h1>
        <p className="text-muted-foreground text-sm">Registro de cambios en todos los eventos</p>
      </div>

      {/* filtros */}
      <div className="bg-card rounded-lg border border-border p-4">
        <div className="flex items-center gap-2 mb-3 text-sm text-muted-foreground">
          <Filter className="w-4 h-4" /> Filtros
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="relative lg:col-span-2">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar (evento, usuario, cambios...)"
              className="w-full bg-secondary border border-border rounded-md pl-9 pr-9 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
            />
            {q && (
              <button
                onClick={() => setQ("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                title="Limpiar"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <select value={action} onChange={(e) => setAction(e.target.value)} className={selectClass}>
            <option value="">Acción</option>
            <option value="Creó">Creó</option>
            <option value="Editó">Editó</option>
          </select>

          <select value={actor} onChange={(e) => setActor(e.target.value)} className={selectClass}>
            <option value="">Usuario</option>
            {users.map((u) => (
              <option key={u} value={u}>{u}</option>
            ))}
          </select>

          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={selectClass} />
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={selectClass} />
        </div>
      </div>

      <div className="bg-card rounded-lg border border-border overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-muted-foreground">
              <th className="text-left py-3 px-4">Fecha/Hora</th>
              <th className="text-left py-3 px-4">Evento</th>
              <th className="text-left py-3 px-4">Acción</th>
              <th className="text-left py-3 px-4">Usuario</th>
              <th className="text-left py-3 px-4">Cambios</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((a) => (
              <tr key={a.id} className="border-b border-border/50 hover:bg-accent/30 transition-colors">
                <td className="py-3 px-4 text-muted-foreground whitespace-nowrap">
                  {new Date(a.when).toLocaleString("es-PY")}
                </td>
                <td className="py-3 px-4">
                  <span className="text-primary font-mono text-xs">{a.event_code}</span>
                </td>
                <td className="py-3 px-4">
                  <span className={`px-2 py-1 rounded text-xs font-medium text-background ${ACTION_BADGE[a.action] || "bg-muted"}`}>
                    {a.action}
                  </span>
                </td>
                <td className="py-3 px-4 font-medium">{a.user_name || "admin"}</td>
                <td className="py-3 px-4">
                  <div className="flex items-start gap-3">
                    <div className="min-w-0">
                      <div className="text-sm break-words whitespace-normal">
                        {summarizeChanges(a.changes)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelected({ title: `${a.event_code} · ${a.user_name || "admin"} · ${a.action}`, changes: a.changes || "" })}
                      className="shrink-0 rounded-md border border-border bg-card px-3 py-1 text-xs hover:bg-accent transition"
                    >
                      Ver
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={5} className="py-10 text-center text-muted-foreground">
                  No hay registros con esos filtros.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <ChangesModal
        open={!!selected}
        onClose={() => setSelected(null)}
        title={selected?.title || ""}
        changes={selected?.changes || ""}
      />
    </div>
  );
}
