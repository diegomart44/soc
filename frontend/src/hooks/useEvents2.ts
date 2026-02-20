import { useState, useEffect, useCallback } from "react";
import {
  apiCreateEvent,
  apiGenerateCodigo,
  apiGetEvent,
  apiListAudit,
  apiListEvents,
  apiUpdateEvent,
  AuditRow,
  EventRow,
} from "@/lib/djangoApi";

export type { EventRow, AuditRow };

export function useEvents() {
  const [events, setEvents] = useState<EventRow[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchEvents = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiListEvents();
      setEvents(data || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchEvents();
  }, [fetchEvents]);

  return { events, loading, refetch: fetchEvents };
}

export function useEventById(id: string) {
  const [event, setEvent] = useState<EventRow | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;

    (async () => {
      setLoading(true);
      try {
        const data = await apiGetEvent(Number(id));
        if (mounted) setEvent(data);
      } finally {
        if (mounted) setLoading(false);
      }
    })();

    return () => {
      mounted = false;
    };
  }, [id]);

  return { event, loading };
}

export function useAuditLog(eventId?: number) {
  const [audit, setAudit] = useState<AuditRow[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let mounted = true;

    (async () => {
      // ✅ si no hay eventId, NO pedimos auditoría (evita 403 y evita pantallas en blanco)
      if (!eventId) {
        if (mounted) {
          setAudit([]);
          setLoading(false);
        }
        return;
      }

      setLoading(true);
      try {
        const data = await apiListAudit(eventId);
        if (mounted) setAudit(Array.isArray(data) ? data : []);
      } catch {
        // ✅ si hay error (403 o red), nunca romper la UI
        if (mounted) setAudit([]);
      } finally {
        if (mounted) setLoading(false);
      }
    })();

    return () => {
      mounted = false;
    };
  }, [eventId]);

  return { audit, loading };
}

export async function generateCodigo(tipo: string): Promise<string> {
  return apiGenerateCodigo(tipo);
}

export async function addEvent(event: Omit<EventRow, "id" | "created_at" | "updated_at">) {
  const data = await apiCreateEvent(event);
  return { data, error: null };
}

export async function updateEvent(id: string, _oldEvent: EventRow, updates: Partial<EventRow>) {
  const data = await apiUpdateEvent(Number(id), updates);
  return { data, error: null };
}