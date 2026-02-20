import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { FileDown } from "lucide-react";
import type { EventRow } from "@/hooks/useEvents";
import { exportDashboardPdf } from "@/lib/exportDashboardPdf";

interface GroupedData {
  name: string;
  value: number;
}

interface ReportGroup {
  key: string;
  label: string;
  data: GroupedData[];
}

interface ExportReportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  events: EventRow[];
  groups: ReportGroup[];
}

export function ExportReportDialog({ open, onOpenChange, events, groups }: ExportReportDialogProps) {
  const [includeStats, setIncludeStats] = useState(true);
  const [selectedGroups, setSelectedGroups] = useState<Set<string>>(new Set(groups.map(g => g.key)));

  const toggleGroup = (key: string) => {
    setSelectedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleExport = () => {
    const sections = groups.filter(g => selectedGroups.has(g.key));
    exportDashboardPdf(events, sections, includeStats);
    onOpenChange(false);
  };

  const canExport = includeStats || selectedGroups.size > 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Exportar Reporte PDF</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <p className="text-sm text-muted-foreground">Selecciona las secciones que deseas incluir en el reporte:</p>

          <div className="flex items-center gap-3">
            <Checkbox id="stats" checked={includeStats} onCheckedChange={(v) => setIncludeStats(!!v)} />
            <Label htmlFor="stats" className="text-sm font-medium cursor-pointer">Resumen general (Total, Abiertos, Cerrados, Críticos)</Label>
          </div>

          <div className="border-t border-border pt-3 space-y-3">
            <p className="text-xs text-muted-foreground font-medium uppercase tracking-wide">Agrupaciones</p>
            {groups.map((g) => (
              <div key={g.key} className="flex items-center gap-3">
                <Checkbox
                  id={g.key}
                  checked={selectedGroups.has(g.key)}
                  onCheckedChange={() => toggleGroup(g.key)}
                />
                <Label htmlFor={g.key} className="text-sm cursor-pointer">
                  Por {g.label} <span className="text-muted-foreground">({g.data.length} categorías)</span>
                </Label>
              </div>
            ))}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={handleExport} disabled={!canExport} className="gap-2">
            <FileDown className="w-4 h-4" /> Generar PDF
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
