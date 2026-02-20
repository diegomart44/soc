import { ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, Link, useNavigate } from "react-router-dom";
import { LayoutDashboard, BookOpen, PlusCircle, ClipboardList, LogOut } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import logoDash from "@/assets/logodashboard.png";
import ThemeToggle from "@/components/ThemeToggle";

const baseNavItems = [
  { label: "Dashboard", icon: LayoutDashboard, path: "/" },
  { label: "Bitácora", icon: BookOpen, path: "/bitacora" },
  { label: "Nuevo Evento", icon: PlusCircle, path: "/nuevo-evento" },
  { label: "Auditoría", icon: ClipboardList, path: "/auditoria" },
];

const titleByPath: Record<string, string> = {
  "/": "Dashboard",
  "/bitacora": "Bitácora",
  "/nuevo-evento": "Nuevo Evento",
  "/auditoria": "Auditoría",
};

const IDLE_MS = 15 * 60 * 1000; // 15 minutos
const WARNING_MS = 14 * 60 * 1000; // aviso al minuto 14

export default function AppLayout({ children }: { children: ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { profile, user, signOut } = useAuth();

  const [showIdleWarning, setShowIdleWarning] = useState(false);

  const idleTimerRef = useRef<number | null>(null);
  const warnTimerRef = useRef<number | null>(null);

  const displayName = useMemo(() => {
    // 1) si backend envía display_name/full_name, usar eso
    const uAny = user as any;
    const display = (uAny?.display_name ? String(uAny.display_name) : "").trim();
    if (display) return display;

    const full = (uAny?.full_name ? String(uAny.full_name) : "").trim();
    if (full) return full;

    // 2) si profile trae nombre (por si tu hook lo usa)
    const p = (profile?.nombre || "").trim();
    if (p) return p;

    // 3) first/last
    const first = (uAny?.first_name ? String(uAny.first_name) : "").trim();
    const last = (uAny?.last_name ? String(uAny.last_name) : "").trim();
    const full2 = `${first}${last ? " " + last : ""}`.trim();
    if (full2) return full2;

    // 4) fallback final
    return user?.username || "Usuario";
  }, [profile?.nombre, user]);

  const cargoInstitucional = useMemo(() => {
    const uAny = user as any;
    const fromApi = (uAny?.cargo ? String(uAny.cargo) : "").trim();
    if (fromApi) return fromApi;

    // ✅ rol calculado por backend (corrige casos donde el analista aparece como jefe)
    const role = (uAny?.role ? String(uAny.role) : "").trim();
    if (role) return role;

    const fromProfile = (profile?.cargo || "").trim();
    if (fromProfile) return fromProfile;

    // fallback por grupos
    const groups: string[] = (user?.groups || []) as any;
    if (user?.is_superuser || groups.includes("Jefe")) return "Jefe SOC";
    if (groups.includes("Analista")) return "Analista SOC";
    return "Usuario";
  }, [profile?.cargo, user]);

  const isBoss = useMemo(() => {
    if (!user) return false;
    const uAny = user as any;
    const role = (uAny?.role ? String(uAny.role) : "").trim();
    if (role) return role === "Jefe SOC";
    const groups: string[] = (user?.groups || []) as any;
    // si hay mala asignación (Jefe + Analista), preferimos Analista
    if (groups.includes("Analista")) return false;
    return user.is_superuser || groups.includes("Jefe");
  }, [user]);

  const navItems = useMemo(() => {
    // ✅ Política solicitada: la Auditoría General NO se muestra al perfil Analista.
    // (El analista verá auditoría solo dentro del evento.)
    if (isBoss) return baseNavItems;
    return baseNavItems.filter((x) => x.path !== "/auditoria");
  }, [isBoss]);

  useEffect(() => {
    if (!user) return;

    const clearTimers = () => {
      if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
      if (warnTimerRef.current) window.clearTimeout(warnTimerRef.current);
      idleTimerRef.current = null;
      warnTimerRef.current = null;
    };

    const resetTimers = () => {
      clearTimers();
      setShowIdleWarning(false);

      warnTimerRef.current = window.setTimeout(() => {
        setShowIdleWarning(true);
      }, WARNING_MS);

      idleTimerRef.current = window.setTimeout(async () => {
        setShowIdleWarning(false);
        try {
          await signOut();
        } finally {
          navigate("/login");
        }
      }, IDLE_MS);
    };

    const events = ["mousemove", "mousedown", "keydown", "scroll", "touchstart"];
    events.forEach((ev) => window.addEventListener(ev, resetTimers, { passive: true }));

    resetTimers();

    return () => {
      clearTimers();
      events.forEach((ev) => window.removeEventListener(ev, resetTimers));
    };
  }, [user, navigate, signOut]);

  const stayLoggedIn = () => {
    setShowIdleWarning(false);
    window.dispatchEvent(new Event("mousemove"));
  };

  const pageTitle = useMemo(() => {
    const p = location.pathname;
    if (p.startsWith("/evento/")) return "Detalle de evento";
    if (p.startsWith("/editar-evento/")) return "Editar evento";
    return titleByPath[p] || "SOC";
  }, [location.pathname]);

  return (
    <div className="flex min-h-screen">
      {/* Sidebar */}
      <aside className="w-60 flex-shrink-0 bg-sidebar border-r border-sidebar-border flex flex-col">
        <div className="p-5 flex items-center gap-3 border-b border-sidebar-border">
          <img src={logoDash} alt="Logo" className="w-10 h-10 object-contain" />
          <div className="min-w-0">
            <h1 className="text-sm font-bold text-sidebar-accent-foreground truncate">
              Hola {displayName}
            </h1>
            <p className="text-xs text-sidebar-foreground truncate">
              Centro de Operaciones de Seguridad
            </p>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => {
            const active = location.pathname === item.path;
            const isPrimary = item.path === "/nuevo-evento";
            return (
              <Link
                key={item.path}
                to={item.path}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-md text-sm transition-colors ${
                  active
                    ? "bg-sidebar-accent text-sidebar-primary font-semibold"
                    : isPrimary
                      ? "bg-primary text-primary-foreground hover:opacity-90"
                      : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                }`}
              >
                <item.icon className="w-4 h-4" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t border-sidebar-border flex items-center gap-3">
          <div className="w-8 h-8 rounded-full bg-primary/20 flex items-center justify-center text-xs font-bold text-primary">
            {(displayName || "U")[0].toUpperCase()}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-sidebar-accent-foreground truncate">
              {displayName}
            </p>
            <p className="text-xs text-sidebar-foreground truncate">
              {cargoInstitucional}
            </p>
          </div>
          <span className="text-[10px] text-sidebar-foreground/70">●</span>
        </div>
      </aside>

      {/* Main */}
      <main className="flex-1 overflow-auto">
        <header className="sticky top-0 z-40 border-b border-border bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/60">
          <div className="px-6 py-4 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <h2 className="text-lg font-semibold truncate">{pageTitle}</h2>
              <p className="text-xs text-muted-foreground truncate">
                {cargoInstitucional} · {displayName}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <Link
                to="/nuevo-evento"
                className="inline-flex items-center gap-2 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:opacity-90"
                title="Crear un nuevo evento"
              >
                <PlusCircle className="w-4 h-4" />
                Nuevo
              </Link>

              <ThemeToggle />

              <button
                type="button"
                className="inline-flex items-center justify-center rounded-md border border-border bg-card px-3 py-2 text-sm hover:bg-accent transition"
                title="Cerrar sesión"
                onClick={() => {
                  setShowIdleWarning(false);
                  signOut();
                }}
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </header>

        <div className="p-6">{children}</div>
      </main>

      {/* Idle warning modal */}
      {showIdleWarning && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-lg border border-border bg-card p-6 shadow-xl">
            <h2 className="text-lg font-semibold mb-2">Sesión por expirar</h2>
            <p className="text-sm text-muted-foreground mb-4">
              Por seguridad, tu sesión se cerrará automáticamente en 1 minuto por inactividad.
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={async () => {
                  setShowIdleWarning(false);
                  await signOut();
                  navigate("/login");
                }}
                className="px-4 py-2 rounded-md border border-border bg-secondary text-foreground text-sm hover:opacity-90"
              >
                Cerrar ahora
              </button>
              <button
                onClick={stayLoggedIn}
                className="px-4 py-2 rounded-md bg-primary text-primary-foreground text-sm font-medium hover:opacity-90"
              >
                Seguir conectado
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
