import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { AuthProvider, useAuth } from "@/hooks/useAuth";
import AppLayout from "./components/AppLayout";
import { toast } from "@/components/ui/sonner";
import { ApiError } from "@/lib/djangoApi";
import { lazy, Suspense } from "react";
import { Loader2 } from "lucide-react";

const Dashboard = lazy(() => import("./pages/Dashboard"));
const Bitacora = lazy(() => import("./pages/Bitacora"));
const NuevoEvento = lazy(() => import("./pages/NuevoEvento"));
const Auditoria = lazy(() => import("./pages/Auditoria"));
const EventoDetalle = lazy(() => import("./pages/EventoDetalle"));
const EditarEvento = lazy(() => import("./pages/EditarEvento"));
const Login = lazy(() => import("./pages/Login"));
const NotFound = lazy(() => import("./pages/NotFound"));

function formatError(e: unknown): string {
  if (e instanceof ApiError) return e.message || `HTTP ${e.status}`;
  if (e instanceof Error) return e.message;
  return "Error inesperado";
}

const queryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (error) => {
      // 401 se maneja en AuthProvider via api:unauthorized
      const msg = formatError(error);
      if (msg && !msg.includes("HTTP 401")) toast.error(msg);
    },
  }),
  mutationCache: new MutationCache({
    onError: (error) => {
      const msg = formatError(error);
      if (msg && !msg.includes("HTTP 401")) toast.error(msg);
    },
  }),
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 5 * 60_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
    mutations: {
      retry: 0,
    },
  },
});

function ProtectedRoutes() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!user) {
    return (
      <Suspense fallback={<div className="min-h-screen bg-background flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin" /></div>}>
        <Login />
      </Suspense>
    );
  }

  return (
    <AppLayout>
      <Suspense fallback={<div className="min-h-screen bg-background flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin" /></div>}>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/bitacora" element={<Bitacora />} />
          <Route path="/nuevo-evento" element={<NuevoEvento />} />
          <Route path="/auditoria" element={<Auditoria />} />
          <Route path="/evento/:id" element={<EventoDetalle />} />
          <Route path="/editar-evento/:id" element={<EditarEvento />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </AppLayout>
  );
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <AuthProvider>
          <ProtectedRoutes />
        </AuthProvider>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
