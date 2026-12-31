import "server-only";
import { createAdminClient } from "./supabase/admin";
import { appUrl, button, esc, sendMail } from "./email";
import type { DayoffRequest, FinanceDocument, Station } from "./types";
import { fmtDate } from "./dayoff";

type Admin = ReturnType<typeof createAdminClient>;

/** Each finance team gets three emails at the end of the month. This file sends the first two; hours-flow.ts sends "hours". */
export type MailKind = "dayoff" | "sick" | "hours";
export type AbsenceKind = Exclude<MailKind, "hours">;

export const MAIL_TITLE: Record<MailKind, string> = { dayoff: "ימי חופש", sick: "ימי מחלה ומילואים", hours: "דוחות שעות" };

/** The rows of each email. Reserve duty goes with the sick days: both are documents the employee uploads. */
const inKind = (kind: AbsenceKind) => (r: ReportRow) => (r.kind === "חופשה") === (kind === "dayoff");
export const isAbsenceKind = (s: unknown): s is AbsenceKind => s === "dayoff" || s === "sick";

/** monthly_reports logs one row per email: its finance_group column holds "<group>:<kind>". */
export const logKey = (group: string, kind: MailKind) => `${group}:${kind}`;

export async function wasMailed(admin: Admin, month: string, group: string, kind: MailKind) {
  const { data, error } = await admin.from("monthly_reports").select("month").eq("month", month).eq("finance_group", logKey(group, kind)).maybeSingle();
  if (error) throw error; // unknown: better to fail and retry than to send twice
  return !!data;
}

export async function logMailed(admin: Admin, month: string, group: string, kind: MailKind) {
  await admin.from("monthly_reports").upsert({ month, finance_group: logKey(group, kind), sent_at: new Date().toISOString() });
}

/** The mailboxes of every finance group. */
export async function financeMailboxes(admin: Admin) {
  const { data } = await admin.from("finance_recipients").select("finance_group, email");
  const out = new Map<string, string[]>();
  for (const g of data ?? []) out.set(g.finance_group, [...(out.get(g.finance_group) ?? []), g.email]);
  return out;
}

export const archiveUrl = (month: string) => appUrl(`/archive?month=${month}`);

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
export async function buildReport(admin: Admin, month: string, financeGroup: string, kind?: AbsenceKind) {
  const { first, last } = monthBounds(month);
  const { data: stations } = await admin.from("stations").select("*").eq("finance_group", financeGroup);
  const st = (stations ?? []) as Station[];
  const ids = st.map((s) => s.id);
  const stationName = new Map(st.map((s) => [s.id, s.name]));

  const [{ data: offs, error: e1 }, { data: docs, error: e2 }, { data: people }] = await Promise.all([
    admin.from("dayoff_requests").select("*").in("station_id", ids).eq("status", "approved").lte("start_date", last).gte("end_date", first),
    admin.from("finance_documents").select("*").in("station_id", ids).in("doc_type", ["sick", "reserve"]).not("start_date", "is", null).lte("start_date", last),
    admin.from("profiles").select("id, full_name"),
  ]);
  if (e1 || e2) throw e1 ?? e2; // never email a report that looks empty because a read failed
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
      link: appUrl(`/finance/${d.id}/print`),
    });
  }
  rows.sort((a, b) => a.employee.localeCompare(b.employee, "he") || a.from.localeCompare(b.from));
  return { rows: kind ? rows.filter(inKind(kind)) : rows, stations: st };
}

/** CSV that opens correctly in Excel with Hebrew (UTF-8 BOM). */
export function toCsv(rows: ReportRow[]) {
  const q = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const head = ["עובד/ת", "תחנה", "סוג", "מתאריך", "עד תאריך", "ימים בחודש"];
  const lines = rows.map((r) => [r.employee, r.station, r.kind, fmtDate(r.from), fmtDate(r.to), r.daysInMonth].map(q).join(","));
  return "\uFEFF" + [head.map(q).join(","), ...lines].join("\r\n");
}

function reportHtml(rows: ReportRow[], month: string, kind: AbsenceKind, title: string) {
  const td = "padding:6px 10px;border:1px solid #e5e7eb;text-align:right";
  const totals = new Map<string, number>();
  for (const r of rows) totals.set(r.kind, (totals.get(r.kind) ?? 0) + r.daysInMonth);
  return `<h2 style="margin:0 0 6px">${MAIL_TITLE[kind]} – ${hebrewMonth(month)}</h2>
<p style="margin:0 0 14px;color:#4b5563">${esc(title)} &rlm;· ${rows.length ? `${rows.length} רשומות · ${[...totals].map(([k, v]) => `${k}: ${v} ימים`).join(" · ")}` : `אין ${MAIL_TITLE[kind]} החודש`}</p>
${rows.length ? `<table style="border-collapse:collapse;font-size:14px">
<tr style="background:#f9fafb"><th style="${td}">עובד/ת</th><th style="${td}">תחנה</th><th style="${td}">סוג</th><th style="${td}">תאריכים</th><th style="${td}">ימים בחודש</th></tr>
${rows.map((r) => `<tr><td style="${td}"><a href="${r.link}">${esc(r.employee)}</a></td><td style="${td}">${esc(r.station)}</td><td style="${td}">${r.kind}</td><td style="${td}">${fmtDate(r.from)}${r.to !== r.from ? ` – ${fmtDate(r.to)}` : ""}</td><td style="${td}">${r.daysInMonth}</td></tr>`).join("\n")}
</table>
<p style="color:#6b7280;font-size:13px">היעדרות שחוצה חודשים נספרת בכל חודש לפי הימים שנופלים בו. קובץ Excel מצורף.</p>` : ""}
<p>${button(archiveUrl(month), "לכל הטפסים, מוכנים להדפסה")}</p>`;
}

/** Emails each finance team its days off and its sick / reserve days for `month`, one email each. Skips what was already sent unless forced. */
export async function sendAbsenceReports(month: string, force: boolean, onlyGroup?: string) {
  const admin = createAdminClient();
  const out: Record<string, string> = {};
  for (const [group, to] of await financeMailboxes(admin)) {
    if (onlyGroup && group !== onlyGroup) continue;
    for (const kind of ["dayoff", "sick"] as const) {
      const key = logKey(group, kind);
      if (!force && (await wasMailed(admin, month, group, kind))) { out[key] = "already sent"; continue; }
      const { rows, stations } = await buildReport(admin, month, group, kind);
      const title = stations.map((s) => s.name).join(" + ");
      const ok = await sendMail({
        to,
        subject: `${MAIL_TITLE[kind]} – ${hebrewMonth(month)} – ${title}`,
        html: reportHtml(rows, month, kind, title),
        attachments: rows.length
          ? [{ filename: `${MAIL_TITLE[kind]} ${month}.csv`, content: Buffer.from(toCsv(rows), "utf8"), contentType: "text/csv; charset=utf-8" }]
          : [],
      });
      if (ok) await logMailed(admin, month, group, kind);
      out[key] = ok ? `sent (${rows.length} rows)` : "email failed";
    }
  }
  return out;
}
