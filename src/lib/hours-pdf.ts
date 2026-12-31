import "server-only";
import path from "path";
import PDFDocument from "pdfkit";
import bidiFactory from "bidi-js";
import { fmtDate, fmtDateTime } from "./dayoff";
import { stationLogo } from "./logos";
import {
  crossesMidnight, dayLetter, entryMinutes, fmtDecimal, fmtMinutes, incompleteCount, isWeekend, monthLabel, reportRows, workDays,
  type HoursReport,
} from "./hours";

const FONTS = path.join(process.cwd(), "src/assets/fonts");
const bidi = bidiFactory();

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const M = 40; // page margin
const W = PAGE_W - 2 * M;
const GRAY = "#6b7280";
const LINE = "#9ca3af";

export type HoursPdfData = { report: HoursReport; employee: string; station: string; manager: string };

/** Approved (or still waiting) hours reports as one printable PDF, each report on its own A4 page. */
export async function hoursPdf(...reports: HoursPdfData[]): Promise<Buffer> {
  const regular = path.join(FONTS, "Heebo_400Regular.ttf");
  const doc = new PDFDocument({ size: "A4", margin: 0, font: regular, info: { Title: reports.length === 1 ? `דוח שעות – ${reports[0].employee} – ${monthLabel(reports[0].report.month)}` : `דוחות שעות – ${monthLabel(reports[0].report.month)}` } });
  doc.registerFont("r", regular).registerFont("b", path.join(FONTS, "Heebo_700Bold.ttf"));
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<void>((ok, fail) => { doc.on("end", ok); doc.on("error", fail); });

  /**
   * Draws one line of mixed Hebrew / numbers. PDFs have no text direction, so the line is put in
   * visual order first (bidi) and drawn letter by letter. x is the right edge, the centre or the left edge.
   */
  const text = (s: string, x: number, y: number, o: { size?: number; bold?: boolean; color?: string; align?: "right" | "center" | "left"; max?: number } = {}) => {
    const visual = [...bidi.getReorderedString(s, bidi.getEmbeddingLevels(s, "rtl"))];
    doc.font(o.bold ? "b" : "r").fillColor(o.color ?? "#111827");
    let size = o.size ?? 10;
    const measure = () => { doc.fontSize(size); return visual.map((c) => doc.widthOfString(c)); };
    let widths = measure();
    let total = widths.reduce((a, b) => a + b, 0);
    if (o.max && total > o.max) { size *= o.max / total; widths = measure(); total = widths.reduce((a, b) => a + b, 0); }
    let at = o.align === "left" ? x : o.align === "center" ? x - total / 2 : x - total;
    visual.forEach((c, i) => { doc.text(c, at, y, { lineBreak: false }); at += widths[i]; });
  };

  /** Splits a note into lines that fit the page width. */
  const wrap = (s: string, size: number, bold: boolean) => {
    doc.font(bold ? "b" : "r").fontSize(size);
    const lines: string[] = [];
    for (const word of s.replace(/\s+/g, " ").trim().split(" ")) {
      const longer = lines.length ? `${lines[lines.length - 1]} ${word}` : word;
      if (lines.length && doc.widthOfString(longer) <= W) lines[lines.length - 1] = longer;
      else lines.push(word);
    }
    return lines;
  };

  const draw = ({ report: r, employee, station, manager }: HoursPdfData) => {
    // Notes go between the total and the signatures; their height is needed first, to size the table rows.
    const missing = incompleteCount(r.entries);
    const NOTE_H = 12.5;
    const notes: { line: string; bold: boolean; color?: string }[] = [
      ...(missing ? [{ line: `שימו לב: ב-${missing} משמרות חסרה שעה, והן לא נספרו בסה״כ.`, bold: true, color: "#b91c1c" }] : []),
      ...(r.notes ? wrap(`הערות העובד/ת: ${r.notes}`, 9, false).map((line) => ({ line, bold: false })) : []),
      ...(r.manager_notes ? wrap(`הערות המנהל/ת: ${r.manager_notes}`, 9, true).map((line) => ({ line, bold: true })) : []),
    ];
    const notesH = Math.max(17, notes.length * NOTE_H + 5);

    // Header
    const right = PAGE_W - M;
    text(station, right, 34, { size: 10, color: GRAY });
    text("דוח שעות חודשי", right, 46, { size: 21, bold: true });
    text(`${employee} · ${monthLabel(r.month)}`, right, 75, { size: 13, bold: true, max: W - 80 });
    const logo = stationLogo(r.station_id);
    if (logo) { try { doc.image(path.join(process.cwd(), "public", logo), M, 34, { fit: [58, 58] }); } catch { /* the form is fine without a logo */ } }
    doc.moveTo(M, 98).lineTo(right, 98).lineWidth(1.5).strokeColor("#111827").stroke();

    // Table: right to left, date first. The row height adapts so a normal month fits on one page.
    const cols = [
      { title: "תאריך", w: 0.24 }, { title: "יום", w: 0.1 }, { title: "כניסה", w: 0.2 }, { title: "יציאה", w: 0.24 }, { title: "סה״כ שעות", w: 0.22 },
    ];
    const centers: number[] = [];
    const edges: number[] = [right];
    for (const c of cols) { const x = edges[edges.length - 1]; centers.push(x - (c.w * W) / 2); edges.push(x - c.w * W); }

    const rows = reportRows(r.month, r.entries);
    const bottom = PAGE_H - 155 - notesH; // room for the total, notes and signatures
    let y = 108;
    const rowH = Math.max(13, Math.min(17, (bottom - y) / (rows.length + 1)));
    const drawRow = (cells: string[], o: { bold?: boolean; fill?: string; color?: string } = {}) => {
      if (o.fill) doc.rect(M, y, W, rowH).fill(o.fill);
      doc.lineWidth(0.5).strokeColor(LINE).rect(M, y, W, rowH).stroke();
      for (const x of edges.slice(1, -1)) doc.moveTo(x, y).lineTo(x, y + rowH).stroke();
      cells.forEach((c, i) => c && text(c, centers[i], y + (rowH - 13) / 2, { size: 9.5, bold: o.bold, align: "center", color: o.color }));
      y += rowH;
    };
    const head = () => drawRow(cols.map((c) => c.title), { bold: true, fill: "#e5e7eb" });
    head();
    for (const { date, first, entry: e } of rows) {
      if (y + rowH > bottom + 1) { doc.addPage({ size: "A4", margin: 0 }); y = M; head(); }
      drawRow([
        first ? fmtDate(date) : "",
        first ? dayLetter(date) : "",
        e ? e.start ?? "חסר" : "",
        e ? (e.end ?? "חסר") + (crossesMidnight(e) ? " (למחרת)" : "") : "",
        e?.start && e.end ? fmtMinutes(entryMinutes(e)) : "",
      ], { fill: isWeekend(date) ? "#f3f4f6" : undefined, bold: !!e });
    }

    // Total
    y += 8;
    doc.rect(M, y, W, 24).fill("#111827");
    text(`סה״כ שעות: ${fmtMinutes(r.total_minutes)}`, right - 10, y + 3, { size: 12.5, bold: true, color: "#ffffff" });
    text(`${fmtDecimal(r.total_minutes)} שעות (עשרוני) · ${workDays(r.entries)} ימי עבודה`, M + 10, y + 5, { size: 10, color: "#ffffff", align: "left" });
    y += 29;
    notes.forEach((n, i) => text(n.line, right, y + i * NOTE_H, { size: 9, bold: n.bold, color: n.color, max: W }));
    y += notesH;

    // Signatures
    const boxW = (W - 14) / 2;
    const sign = (x: number, role: string, name: string, at: string | null, sig: string | null, none: string) => {
      doc.lineWidth(0.7).strokeColor(LINE).roundedRect(x, y, boxW, 74, 5).stroke();
      if (sig) { try { doc.image(Buffer.from(sig.split(",")[1], "base64"), x + 10, y + 5, { fit: [boxW - 20, 34], align: "center", valign: "center" }); } catch { /* unreadable signature image */ } }
      else text(none, x + boxW / 2, y + 14, { size: 9, color: GRAY, align: "center" });
      doc.moveTo(x + 8, y + 43).lineTo(x + boxW - 8, y + 43).stroke();
      text(`${role}: ${name}`, x + boxW - 10, y + 45, { size: 9.5, bold: true, max: boxW - 20 });
      if (at) text(fmtDateTime(at), x + boxW - 10, y + 58, { size: 8.5, color: GRAY });
    };
    sign(right - boxW, "העובד/ת", employee, r.submitted_at, r.employee_signature, r.auto_submitted ? "נשלח אוטומטית בסוף החודש" : "");
    sign(M, "אישור מנהל/ת", manager || "—", r.status === "approved" ? r.decided_at : null,
      r.status === "approved" ? r.manager_signature : null, r.status === "approved" ? "" : "עוד לא אושר");

    text(`הופק מהקונסולה · ${fmtDateTime(new Date().toISOString())}`, right, PAGE_H - 30, { size: 8, color: GRAY });
    text(r.id.slice(0, 8).toUpperCase(), M, PAGE_H - 30, { size: 8, color: GRAY, align: "left" });
  };

  reports.forEach((d, i) => { if (i) doc.addPage({ size: "A4", margin: 0 }); draw(d); });
  doc.end();
  await done;
  return Buffer.concat(chunks);
}
