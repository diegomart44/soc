import { createContext, useContext, useEffect, useMemo, useState, ReactNode } from "react";
import { apiLogin, apiLogout, apiMe, DjangoUser } from "@/lib/djangoApi";
import { toast } from "@/components/ui/sonner";

type Profile = { nombre: string; cargo: string };

interface AuthContextType {
  user: DjangoUser | null;
  loading: boolean;
  profile: Profile | null;
  signIn: (username: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  loading: true,
  profile: null,
  signIn: async () => {},
  signOut: async () => {},
  refresh: async () => {},
});

function buildProfile(u: DjangoUser | null): Profile | null {
  if (!u) return null;
  const isBoss = u.is_superuser || u.groups?.includes("Jefe");
  return {
    nombre: u.username,
    cargo: isBoss ? "Jefe SOC" : (u.groups?.includes("Analista") ? "Analista SOC" : "Usuario"),
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<DjangoUser | null>(null);
  const [loading, setLoading] = useState(true);

  const profile = useMemo(() => buildProfile(user), [user]);

  const refresh = async () => {
    try {
      const r = await apiMe();
      setUser(r.user);
    } catch {
      setUser(null);
    }
  };

  useEffect(() => {
    (async () => {
      setLoading(true);
      await refresh();
      setLoading(false);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Si el backend responde 401 (cookie expirada), cortamos la sesión en el frontend.
  useEffect(() => {
    const onUnauthorized = () => {
      setUser(null);
      toast.error("Tu sesión expiró. Volvé a iniciar sesión.");
    };
    window.addEventListener("api:unauthorized", onUnauthorized as EventListener);
    return () => window.removeEventListener("api:unauthorized", onUnauthorized as EventListener);
  }, []);

  const signIn = async (username: string, password: string) => {
    await apiLogin(username, password);
    await refresh();
  };

  const signOut = async () => {
    try {
      await apiLogout();
    } finally {
      setUser(null);
    }
  };

  return (
    <AuthContext.Provider value={{ user, loading, profile, signIn, signOut, refresh }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
