import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import type { EventRow } from "@/hooks/useEvents";

export function exportEventsToPdf(events: EventRow[], title = "Bitácora SOC") {
  const doc = new jsPDF({ orientation: "landscape" });

  doc.setFontSize(16);
  doc.text(title, 14, 18);
  doc.setFontSize(9);
  doc.text(`Generado: ${new Date().toLocaleString("es-AR")}`, 14, 24);

  autoTable(doc, {
    startY: 30,
    head: [["Código", "Fecha", "Tipo", "Alerta", "Componente", "Severidad", "Estado", "IP Origen", "Responsable"]],
    body: events.map((e) => [
      e.codigo,
      e.fecha,
      e.tipo,
      e.alerta,
      e.componente,
      e.severidad,
      e.estado,
      e.ip_origen || "—",
      e.responsable || "—",
    ]),
    styles: { fontSize: 8, cellPadding: 2 },
    headStyles: { fillColor: [30, 40, 55], textColor: [180, 220, 210] },
    alternateRowStyles: { fillColor: [25, 32, 45] },
    theme: "grid",
  });

  doc.save(`bitacora_soc_${new Date().toISOString().split("T")[0]}.pdf`);
}
