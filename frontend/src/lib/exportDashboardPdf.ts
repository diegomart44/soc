import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import type { EventRow } from "@/hooks/useEvents";

interface GroupedData {
  name: string;
  value: number;
}

interface ReportSection {
  key: string;
  label: string;
  data: GroupedData[];
}

export function exportDashboardPdf(
  events: EventRow[],
  sections: ReportSection[],
  includeStats: boolean
) {
  const doc = new jsPDF({ orientation: "portrait" });

  doc.setFontSize(18);
  doc.text("Reporte Dashboard SOC", 14, 18);
  doc.setFontSize(9);
  doc.setTextColor(120);
  doc.text(`Generado: ${new Date().toLocaleString("es-AR")}`, 14, 25);
  doc.text(`Total eventos: ${events.length}`, 14, 30);
  doc.setTextColor(0);

  let y = 36;

  if (includeStats) {
    const open = events.filter((e) => e.estado !== "Cerrado").length;
    const closed = events.filter((e) => e.estado === "Cerrado").length;
    const critical = events.filter((e) => e.severidad === "Crítica" && e.estado !== "Cerrado").length;

    autoTable(doc, {
      startY: y,
      head: [["Total", "Abiertos", "Cerrados", "Críticos Activos"]],
      body: [[events.length, open, closed, critical]],
      styles: { fontSize: 10, cellPadding: 4, halign: "center" },
      headStyles: { fillColor: [30, 40, 55], textColor: [180, 220, 210] },
      theme: "grid",
    });
    y = (doc as any).lastAutoTable.finalY + 12;
  }

  for (const section of sections) {
    // Check if we need a new page
    if (y > 240) {
      doc.addPage();
      y = 20;
    }

    const total = section.data.reduce((s, d) => s + d.value, 0);

    doc.setFontSize(13);
    doc.text(`Eventos por ${section.label}`, 14, y);
    y += 4;

    autoTable(doc, {
      startY: y,
      head: [[section.label, "Cantidad", "Porcentaje"]],
      body: section.data
        .sort((a, b) => b.value - a.value)
        .map((d) => [d.name || "Sin asignar", d.value, `${((d.value / total) * 100).toFixed(1)}%`]),
      styles: { fontSize: 9, cellPadding: 3 },
      headStyles: { fillColor: [30, 40, 55], textColor: [180, 220, 210] },
      alternateRowStyles: { fillColor: [240, 245, 250] },
      theme: "grid",
    });

    y = (doc as any).lastAutoTable.finalY + 12;
  }

  doc.save(`reporte_soc_${new Date().toISOString().split("T")[0]}.pdf`);
}
