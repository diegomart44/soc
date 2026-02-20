import { EventRecord, AuditRecord } from "./types";
import { mockEvents, mockAuditLog } from "./mockData";

const EVENTS_KEY = "soc_events";
const AUDIT_KEY = "soc_audit";

function getStoredEvents(): EventRecord[] {
  const stored = localStorage.getItem(EVENTS_KEY);
  return stored ? JSON.parse(stored) : mockEvents;
}

function getStoredAudit(): AuditRecord[] {
  const stored = localStorage.getItem(AUDIT_KEY);
  return stored ? JSON.parse(stored) : mockAuditLog;
}

function saveEvents(events: EventRecord[]) {
  localStorage.setItem(EVENTS_KEY, JSON.stringify(events));
}

function saveAudit(audit: AuditRecord[]) {
  localStorage.setItem(AUDIT_KEY, JSON.stringify(audit));
}

export function getAllEvents(): EventRecord[] {
  return getStoredEvents();
}

export function getEventById(id: string): EventRecord | undefined {
  return getStoredEvents().find((e) => e.id === id);
}

export function addEvent(event: Omit<EventRecord, "id">): EventRecord {
  const events = getStoredEvents();
  const newEvent: EventRecord = { ...event, id: crypto.randomUUID() };
  events.unshift(newEvent);
  saveEvents(events);

  const audit = getStoredAudit();
  audit.unshift({
    id: crypto.randomUUID(),
    fechaHora: new Date().toISOString(),
    eventoCodigo: newEvent.codigo,
    accion: "Creó",
    usuario: "admin",
    cambios: "_: CREATED",
  });
  saveAudit(audit);

  return newEvent;
}

export function updateEvent(id: string, updates: Partial<EventRecord>): EventRecord | undefined {
  const events = getStoredEvents();
  const idx = events.findIndex((e) => e.id === id);
  if (idx === -1) return undefined;

  const old = events[idx];
  const changed: string[] = [];
  for (const key of Object.keys(updates) as (keyof EventRecord)[]) {
    if (updates[key] !== undefined && updates[key] !== old[key]) {
      changed.push(`${key}: ${old[key]} → ${updates[key]}`);
    }
  }

  events[idx] = { ...old, ...updates, ultimaEdicion: "admin" };
  saveEvents(events);

  if (changed.length > 0) {
    const audit = getStoredAudit();
    audit.unshift({
      id: crypto.randomUUID(),
      fechaHora: new Date().toISOString(),
      eventoCodigo: old.codigo,
      accion: "Editó",
      usuario: "admin",
      cambios: changed.join("\n"),
    });
    saveAudit(audit);
  }

  return events[idx];
}

export function getAuditLog(): AuditRecord[] {
  return getStoredAudit();
}

export function getAuditByEvent(codigo: string): AuditRecord[] {
  return getStoredAudit().filter((a) => a.eventoCodigo === codigo);
}

export function generateCodigo(tipo: string): string {
  const events = getStoredEvents();
  const prefix = tipo === "Incidente" ? "INC" : tipo === "Evento" ? "EVT" : tipo === "Vulnerabilidad" ? "VUL" : "FP";
  const year = new Date().getFullYear();
  const existing = events.filter((e) => e.codigo.startsWith(`${prefix}-${year}`));
  const num = existing.length + 1;
  return `${prefix}-${year}-${String(num).padStart(6, "0")}`;
}
