import "server-only";
import { createAdminClient } from "./supabase/admin";
import { appUrl, sendMail } from "./email";
import type { DayoffRequest, FinanceDocument, Station } from "./types";
import { fmtDate } from "./dayoff";

type Admin = ReturnType<typeof createAdminClient>;

export type ReportRow = {
  employee: string;
  station: string;
  kind: "חופשה" | "מחלה" | "מילואים";
  from: string; // full range of the absence
  to: string;
  daysInMonth: number; // only the part that falls in the report month
  link: string;
};

export function monthBounds(month: string) {
  const [y, m] = month.split("-").map(Number);
  const first = `${month}-01`;
  const last = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  return { first, last };
}

export function hebrewMonth(month: string) {
  const [y, m] = month.split("-").map(Number);
  return new Intl.DateTimeFormat("he-IL", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, 15)));
}

function overlapDays(start: string, end: string, first: string, last: string) {
  const a = start > first ? start : first;
  const b = end < last ? end : last;
  if (b < a) return 0;
  return Math.round((new Date(`${b}T00:00:00Z`).getTime() - new Date(`${a}T00:00:00Z`).getTime()) / 86_400_000) + 1;
}

/**
 * Everything that falls in `month` (YYYY-MM) for one finance group: approved days off, and sick / reserve-duty
 * documents with dates. Absences are counted in the month they happen, whenever they were submitted.
 */
export async function buildReport(admin: Admin, month: string, financeGroup: string, appUrl: (p: string) => string) {
  const { first, last } = monthBounds(month);
  const { data: stations } = await admin.from("stations").select("*").eq("finance_group", financeGroup);
  const st = (stations ?? []) as Station[];
  const ids = st.map((s) => s.id);
  const stationName = new Map(st.map((s) => [s.id, s.name]));

  const [{ data: offs }, { data: docs }, { data: people }] = await Promise.all([
    admin.from("dayoff_requests").select("*").in("station_id", ids).eq("status", "approved").lte("start_date", last).gte("end_date", first),
    admin.from("finance_documents").select("*").in("station_id", ids).in("doc_type", ["sick", "reserve"]).not("start_date", "is", null).lte("start_date", last),
    admin.from("profiles").select("id, full_name"),
  ]);
  const name = new Map((people ?? []).map((p) => [p.id as string, p.full_name as string]));

  const rows: ReportRow[] = [];
  for (const r of (offs ?? []) as DayoffRequest[]) {
    rows.push({
      employee: name.get(r.employee_id) ?? "", station: stationName.get(r.station_id) ?? "", kind: "חופשה",
      from: r.start_date, to: r.end_date,
      daysInMonth: r.half_day ? 0.5 : overlapDays(r.start_date, r.end_date, first, last),
      link: appUrl(`/dayoff/${r.id}`),
    });
  }
  for (const d of (docs ?? []) as FinanceDocument[]) {
    const end = d.end_date ?? d.start_date!;
    if (end < first) continue;
    rows.push({
      employee: name.get(d.employee_id) ?? "", station: stationName.get(d.station_id) ?? "",
      kind: d.doc_type === "sick" ? "מחלה" : "מילואים",
      from: d.start_date!, to: end, daysInMonth: overlapDays(d.start_date!, end, first, last),
      link: appUrl(`/finance/all`),
    });
  }
  rows.sort((a, b) => a.employee.localeCompare(b.employee, "he") || a.from.localeCompare(b.from));
  return { rows, stations: st };
}

/** CSV that opens correctly in Excel with Hebrew (UTF-8 BOM). */
export function toCsv(rows: ReportRow[]) {
  const q = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const head = ["עובד/ת", "תחנה", "סוג", "מתאריך", "עד תאריך", "ימים בחודש"];
  const lines = rows.map((r) => [r.employee, r.station, r.kind, fmtDate(r.from), fmtDate(r.to), r.daysInMonth].map(q).join(","));
  return "\uFEFF" + [head.map(q).join(","), ...lines].join("\r\n");
}

export function reportHtml(rows: ReportRow[], month: string, title: string) {
  const td = "padding:6px 10px;border:1px solid #e5e7eb;text-align:right";
  const totals = new Map<string, number>();
  for (const r of rows) totals.set(r.kind, (totals.get(r.kind) ?? 0) + r.daysInMonth);
  return `<h2 style="margin:0 0 6px">דוח היעדרויות – ${hebrewMonth(month)}</h2>
<p style="margin:0 0 14px;color:#4b5563">${title} · ${rows.length} רשומות · ${[...totals].map(([k, v]) => `${k}: ${v} ימים`).join(" · ") || "אין היעדרויות"}</p>
${rows.length ? `<table style="border-collapse:collapse;font-size:14px">
<tr style="background:#f9fafb"><th style="${td}">עובד/ת</th><th style="${td}">תחנה</th><th style="${td}">סוג</th><th style="${td}">תאריכים</th><th style="${td}">ימים בחודש</th></tr>
${rows.map((r) => `<tr><td style="${td}"><a href="${r.link}">${r.employee}</a></td><td style="${td}">${r.station}</td><td style="${td}">${r.kind}</td><td style="${td}">${fmtDate(r.from)}${r.to !== r.from ? ` – ${fmtDate(r.to)}` : ""}</td><td style="${td}">${r.daysInMonth}</td></tr>`).join("\n")}
</table>` : ""}
<p style="color:#6b7280;font-size:13px">היעדרות שחוצה חודשים נספרת בכל חודש לפי הימים שנופלים בו. קובץ Excel מצורף.</p>`;
}

/** Emails each finance team its report for `month`. Skips teams already sent unless forced. */
export async function sendMonthlyReports(month: string, force: boolean) {
  const admin = createAdminClient();
  const { data: groups } = await admin.from("finance_recipients").select("finance_group, email");
  const byGroup = new Map<string, string[]>();
  for (const g of groups ?? []) byGroup.set(g.finance_group, [...(byGroup.get(g.finance_group) ?? []), g.email]);

  const out: Record<string, string> = {};
  for (const [group, to] of byGroup) {
    if (!force) {
      const { data: sent } = await admin.from("monthly_reports").select("month").eq("month", month).eq("finance_group", group).maybeSingle();
      if (sent) { out[group] = "already sent"; continue; }
    }
    const { rows, stations } = await buildReport(admin, month, group, appUrl);
    const title = stations.map((s) => s.name).join(" + ");
    const ok = await sendMail({
      to,
      subject: `דוח היעדרויות חודשי – ${hebrewMonth(month)} – ${title}`,
      html: reportHtml(rows, month, title),
      attachments: [{ filename: `absences-${month}-${group}.csv`, content: Buffer.from(toCsv(rows), "utf8"), contentType: "text/csv; charset=utf-8" }],
    });
    if (ok) await admin.from("monthly_reports").upsert({ month, finance_group: group, sent_at: new Date().toISOString() });
    out[group] = ok ? `sent (${rows.length} rows)` : "email failed";
  }
  return out;
}
