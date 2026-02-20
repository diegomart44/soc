// -----------------------------
// Django API client (session/cookies)
// -----------------------------

export type DjangoUser = {
  id: number;
  username: string;
  groups?: string[];
  is_superuser?: boolean;
  first_name?: string;
  last_name?: string;
  full_name?: string;
  display_name?: string;
  role?: string;
};

export type UserOption = {
  id: number;
  username: string;
  display_name: string;
  role?: string;
};

export type EventRow = {
  id: number;
  codigo: string;
  fecha: string;
  tipo: string;
  alerta: string;
  componente: string;
  severidad: string;
  estado: string;
  ip_origen: string;
  ip_destino: string;
  responsable: string;
  ticket: string;
  fuente: string;
  area: string;
  geolocalizacion: string;
  reputacion: string;
  descripcion: string;
  seguimiento: string;
  creado_por: number | null;
  ultima_edicion: number | null;
  created_at: string;
  updated_at: string;

  // calculados por serializer
  can_edit?: boolean;
  creado_por_is_analyst?: boolean;
  creado_por_name?: string;
};

export type AuditRow = {
  id: number;
  event: number | null;
  action: string;
  user: number | null;
  user_name: string;
  changes: string;
  when: string;
};

export class ApiError extends Error {
  status: number;
  data: any;
  constructor(status: number, message: string, data?: any) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.data = data;
  }
}

const API_BASE = "/api";

function dispatchUnauthorized() {
  try {
    window.dispatchEvent(new CustomEvent("api:unauthorized"));
  } catch {
    // ignore
  }
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
    ...init,
  });

  let data: any = null;
  const isJson = (res.headers.get("content-type") || "").includes("application/json");
  if (isJson) {
    try {
      data = await res.json();
    } catch {
      data = null;
    }
  }

  if (!res.ok) {
    const msg = data?.detail || data?.error || data?.message || `HTTP ${res.status}`;
    const err = new ApiError(res.status, msg, data);
    if (res.status === 401) dispatchUnauthorized();
    throw err;
  }

  // 204 no content
  if (res.status === 204) return null as unknown as T;
  if (isJson) return data as T;

  // fallback for unexpected non-json
  return (await res.text()) as unknown as T;
}

// -----------------------------
// Auth
// -----------------------------

export async function apiCsrf(): Promise<{ ok: boolean }> {
  return apiFetch<{ ok: boolean }>("/auth/csrf/", { method: "GET" });
}

export async function apiLogin(username: string, password: string): Promise<{ ok: boolean; user?: DjangoUser }>{
  return apiFetch("/auth/login/", {
    method: "POST",
    body: JSON.stringify({ username, password }),
  });
}

export async function apiLogout(): Promise<{ ok: boolean }> {
  return apiFetch("/auth/logout/", { method: "POST" });
}

export async function apiMe(): Promise<{ user: DjangoUser | null }> {
  return apiFetch("/me/", { method: "GET" });
}

// -----------------------------
// Users (combobox Responsable)
// -----------------------------

export async function apiListUsers(): Promise<UserOption[]> {
  const r = await apiFetch<{ ok: boolean; users: any[] }>("/users/", { method: "GET" });
  const users = (r?.users || []) as any[];
  return users.map((u) => ({
    id: u.id,
    username: u.username,
    display_name: (u.display_name || u.full_name || u.username || "").trim(),
    role: u.role,
  }));
}

// -----------------------------
// Events
// -----------------------------

export async function apiListEvents(): Promise<EventRow[]> {
  return apiFetch<EventRow[]>("/events/", { method: "GET" });
}

export async function apiGetEvent(id: number | string): Promise<EventRow> {
  return apiFetch<EventRow>(`/events/${id}/`, { method: "GET" });
}

export async function apiCreateEvent(payload: any): Promise<EventRow> {
  return apiFetch<EventRow>("/events/", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function apiUpdateEvent(id: number, payload: Partial<EventRow>): Promise<EventRow> {
  return apiFetch<EventRow>(`/events/${id}/`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function apiGenerateCodigo(tipo: string): Promise<{ codigo: string }> {
  return apiFetch<{ codigo: string }>("/events/generate_codigo/", {
    method: "POST",
    body: JSON.stringify({ tipo }),
  });
}

// -----------------------------
// Audit
// - global: /api/audit/
// - by event: /api/audit/?event=ID
// -----------------------------

export async function apiListAudit(eventId?: number): Promise<AuditRow[]> {
  const qs = eventId ? `?event=${encodeURIComponent(String(eventId))}` : "";
  return apiFetch<AuditRow[]>(`/audit/${qs}`, { method: "GET" });
}

export async function apiGetEventAudit(eventId: number): Promise<AuditRow[]> {
  // por si querés usar el endpoint del evento
  return apiFetch<AuditRow[]>(`/events/${eventId}/audit/`, { method: "GET" });
}
