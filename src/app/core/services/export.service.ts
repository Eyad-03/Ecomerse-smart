import { Injectable } from '@angular/core';

export interface ExportColumn { header: string; key: string; }

/** تصدير أي جدول إلى PDF أو Excel. المكتبات تُحمَّل عند الحاجة فقط. */
@Injectable({ providedIn: 'root' })
export class ExportService {
  private fontReady?: Promise<boolean>;

  async excel(filename: string, columns: ExportColumn[], rows: Record<string, unknown>[]) {
    const XLSX = await import('xlsx');
    const data = rows.map(r => Object.fromEntries(columns.map(c => [c.header, r[c.key] ?? ''])));
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Report');
    XLSX.writeFile(wb, `${filename}.xlsx`);
  }

  /** خط عربي لازم لعرض العربية في PDF (يُحمَّل من assets/fonts إن وُجد) */
  private async loadArabicFont(doc: any): Promise<boolean> {
    this.fontReady ??= (async () => {
      try {
        const res = await fetch('/assets/fonts/NotoNaskhArabic-Regular.ttf');
        if (!res.ok) return false;
        const buf = new Uint8Array(await res.arrayBuffer());
        let bin = ''; buf.forEach(b => (bin += String.fromCharCode(b)));
        (this as any)._fontB64 = btoa(bin);
        return true;
      } catch { return false; }
    })();
    if (!(await this.fontReady)) return false;
    doc.addFileToVFS('NotoNaskh.ttf', (this as any)._fontB64);
    doc.addFont('NotoNaskh.ttf', 'NotoNaskh', 'normal');
    doc.setFont('NotoNaskh');
    return true;
  }

  async pdf(filename: string, title: string, columns: ExportColumn[], rows: Record<string, unknown>[], rtl = true) {
    const { jsPDF } = await import('jspdf');
    const autoTable = (await import('jspdf-autotable')).default;
    const doc = new jsPDF({ orientation: 'landscape' });
    const hasFont = await this.loadArabicFont(doc);
    doc.setFontSize(14);
    doc.text(title, rtl ? doc.internal.pageSize.getWidth() - 14 : 14, 14, { align: rtl ? 'right' : 'left' });
    const cols = rtl ? [...columns].reverse() : columns;
    autoTable(doc, {
      startY: 22,
      head: [cols.map(c => c.header)],
      body: rows.map(r => cols.map(c => String(r[c.key] ?? ''))),
      styles: { font: hasFont ? 'NotoNaskh' : 'helvetica', halign: rtl ? 'right' : 'left', fontSize: 9 },
      headStyles: { fillColor: [91, 60, 196] }
    });
    doc.save(`${filename}.pdf`);
  }
}
