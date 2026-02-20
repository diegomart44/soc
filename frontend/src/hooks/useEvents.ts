import { useCallback, useEffect, useMemo, useState } from "react";
import {
  apiCreateEvent,
  apiGenerateCodigo,
  apiGetEvent,
  apiListAudit,
  apiListEvents,
  apiUpdateEvent,
  type AuditRow,
  type EventRow,
} from "@/lib/djangoApi";

// -----------------
// Listado de eventos
// -----------------

export function useEvents() {
  const [events, setEvents] = useState<EventRow[]>([]);
  const [loading, setLoading] = useState(true);

  const refetch = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiListEvents();
      setEvents(Array.isArray(data) ? data : []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refetch();
  }, [refetch]);

  return { events, loading, refetch, setEvents };
}

// -----------------
// Detalle de evento
// -----------------

export function useEventById(id: string | number) {
  const [event, setEvent] = useState<EventRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>("");

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    setError("");

    apiGetEvent(id)
      .then((ev) => mounted && setEvent(ev))
      .catch((e) => mounted && setError(e?.message || "Error"))
      .finally(() => mounted && setLoading(false));

    return () => {
      mounted = false;
    };
  }, [id]);

  return { event, loading, error, setEvent };
}

// -----------------
// Auditoría (global o por evento)
// -----------------

export function useAuditLog(eventId?: number) {
  const [auditRaw, setAuditRaw] = useState<AuditRow[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let mounted = true;
    setLoading(true);

    apiListAudit(eventId)
      .then((rows) => {
        if (!mounted) return;
        setAuditRaw(Array.isArray(rows) ? rows : []);
      })
      .catch(() => {
        // Nunca romper la UI si hay 403/401/red.
        if (mounted) setAuditRaw([]);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [eventId]);

  // Normalizamos para la UI (mantenemos action en español si ya viene así).
  const audit = useMemo(() => {
    return (auditRaw || []).map((a) => ({
      id: a.id,
      when: a.when,
      user_name: a.user_name || "admin",
      action: a.action || "",
      changes: a.changes || "",
      event: a.event ?? null,
    }));
  }, [auditRaw]);

  return { audit, loading };
}

// -----------------
// Mutaciones usadas por Nuevo/Editar
// -----------------

export async function generateCodigo(tipo: string): Promise<string> {
  const r = await apiGenerateCodigo(tipo);
  return r.codigo;
}

export async function addEvent(payload: Partial<EventRow> & { codigo: string }) {
  const data = await apiCreateEvent(payload);
  return { data, error: null };
}

export async function updateEvent(id: string, _oldEvent: EventRow, updates: Partial<EventRow>) {
  const data = await apiUpdateEvent(Number(id), updates);
  return { data, error: null };
}
