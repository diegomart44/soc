export interface EventRecord {
  id: string;
  codigo: string;
  fecha: string;
  tipo: string;
  alerta: string;
  componente: string;
  severidad: string;
  estado: string;
  ipOrigen: string;
  ipDestino: string;
  responsable: string;
  ticket: string;
  fuente: string;
  area: string;
  geolocalizacion: string;
  reputacion: string;
  descripcion: string;
  seguimiento: string;
  creadoPor: string;
  ultimaEdicion: string;
}

export interface AuditRecord {
  id: string;
  fechaHora: string;
  eventoCodigo: string;
  accion: string;
  usuario: string;
  cambios: string;
}
