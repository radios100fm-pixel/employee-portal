import "server-only";
import { createAdminClient } from "./supabase/admin";
import { appUrl, button, esc, sendMail } from "./email";
import { hoursPdf } from "./hours-pdf";
import {
  HOURS_STATUS, addMonths, fmtDecimal, fmtMinutes, incompleteCount, monthDates, monthLabel, workDays, type HoursReport,
} from "./hours";
import { MAIL_TITLE, archiveUrl, financeMailboxes, logMailed, wasMailed } from "./report";
import { addDays, ilToday } from "./shifts";
import type { Profile, Station } from "./types";

type Admin = ReturnType<typeof createAdminClient>;

/** The manager's notes as an email paragraph; empty when there are none. */
const managerNotesHtml = (r: HoursReport) =>
  r.manager_notes ? `<p><b>הערות המנהל/ת:</b> ${esc(r.manager_notes).replace(/\r?\n/g, "<br>")}</p>` : "";

const first = (p: Pick<Profile, "full_name">) => esc(p.full_name.split(" ")[0]);

async function getActive(admin: Admin, id: string | null) {
  if (!id) return null;
  const { data } = await admin.from("profiles").select("*").eq("id", id).eq("active", true).maybeSingle();
  return data as Profile | null;
}

/** Who approves this employee's hours: the direct manager; if none is set, the station's approver; otherwise the CEO. */
export async function hoursApprover(admin: Admin, employee: Profile): Promise<Profile | null> {
  const manager = await getActive(admin, employee.manager_id);
  if (manager && manager.id !== employee.id) return manager;
  const { data: st } = await admin.from("stations").select("approver_id").eq("id", employee.station_id).single();
  const approver = await getActive(admin, st?.approver_id ?? null);
  if (approver && approver.id !== employee.id) return approver;
  const { data: ceo } = await admin.from("profiles").select("*").eq("is_ceo", true).eq("active", true).maybeSingle();
  return ceo && ceo.id !== employee.id ? (ceo as Profile) : null;
}

/** Sends a draft / returned report to the manager. False when it was already sent or nobody can approve it. */
export async function submitReport(admin: Admin, report: HoursReport, employee: Profile, signature: string | null) {
  const approver = await hoursApprover(admin, employee);
  if (!approver) return false;
  const now = new Date().toISOString();
  const { data } = await admin.from("hours_reports").update({
    status: "pending", station_id: employee.station_id, employee_signature: signature, auto_submitted: !signature,
    submitted_at: now, updated_at: now, manager_id: approver.id, manager_signature: null, decided_at: null, reject_reason: null,
  }).eq("id", report.id).in("status", ["draft", "rejected"]).select("*").maybeSingle();
  if (!data) return false;
  const r = data as HoursReport;
  const missing = incompleteCount(r.entries);
  await sendMail({
    to: approver.email,
    subject: `דוח שעות לאישור – ${employee.full_name} – ${monthLabel(r.month)}`,
    html: `<p>שלום ${first(approver)},</p>
<p>דוח השעות של <b>${esc(employee.full_name)}</b> ל${monthLabel(r.month)} מחכה לאישורך: <b>${fmtMinutes(r.total_minutes)} שעות</b> ב-${workDays(r.entries)} ימי עבודה.</p>
${r.auto_submitted ? "<p>הדוח נשלח אוטומטית בסוף החודש.</p>" : ""}
${missing ? `<p style="color:#b91c1c">שימו לב: ב-${missing} משמרות חסרה שעת כניסה או יציאה, והן לא נספרו.</p>` : ""}
<p>${button(appUrl(`/hours/${r.id}`), "לבדיקה ואישור")}</p>`,
  });
  return true;
}

/**
 * True while an approved report should wait for the month-end email, so finance gets one hours email and not one per
 * employee. Once that email went out (or the month is over), an approval is emailed on its own right away.
 */
export async function waitsForMonthEnd(admin: Admin, r: HoursReport) {
  if (r.finance_sent_at || r.month < ilToday().slice(0, 7)) return false; // finance already has an older copy, or the month is over
  const { data: st } = await admin.from("stations").select("finance_group").eq("id", r.station_id).single();
  return !!st && !(await wasMailed(admin, r.month, st.finance_group, "hours"));
}

/** Everything finance should see about hours in `month`: the sent reports, and hourly employees who sent none. */
export async function monthHours(admin: Admin, month: string, group: string) {
  const [{ data: stations }, { data: reports, error }, { data: people }] = await Promise.all([
    admin.from("stations").select("*").eq("finance_group", group).order("sort"),
    admin.from("hours_reports").select("*").eq("month", month).neq("status", "draft"),
    admin.from("profiles").select("id, full_name, station_id, is_hourly, active"),
  ]);
  if (error) throw error;
  const st = new Map(((stations ?? []) as Station[]).map((s) => [s.id, s.name]));
  const persons = (people ?? []) as Pick<Profile, "id" | "full_name" | "station_id" | "is_hourly" | "active">[];
  const name = new Map(persons.map((p) => [p.id, p.full_name]));
  const all = (reports ?? []) as HoursReport[];
  const items = all.filter((r) => st.has(r.station_id)).map((r) => ({
    report: r, employee: name.get(r.employee_id) ?? "", station: st.get(r.station_id)!, manager: name.get(r.manager_id ?? "") ?? "",
  })).sort((a, b) => a.employee.localeCompare(b.employee, "he"));
  const has = new Set(all.map((r) => r.employee_id));
  const missing = persons.filter((p) => p.is_hourly && p.active && st.has(p.station_id) && !has.has(p.id))
    .map((p) => p.full_name).sort((a, b) => a.localeCompare(b, "he"));
  return { items, missing, title: [...st.values()].join(" + ") };
}

/** A report that was returned to the employee is not a document for finance. */
export const isPrintable = (x: { report: HoursReport }) => x.report.status === "approved" || x.report.status === "pending";

/** The month-end hours email of every finance team: a table and one PDF with all the reports. Never throws. */
export async function sendMonthlyHours(month: string, force: boolean, onlyGroup?: string) {
  const admin = createAdminClient();
  const out: Record<string, string> = {};
  for (const [group, to] of await financeMailboxes(admin)) {
    if (onlyGroup && group !== onlyGroup) continue;
    try {
      if (!force && (await wasMailed(admin, month, group, "hours"))) { out[group] = "already sent"; continue; }
      const { items, missing, title } = await monthHours(admin, month, group);
      if (!items.length && !missing.length) { out[group] = "no hourly employees"; continue; }
      const files = items.filter(isPrintable);
      const waiting = files.filter((x) => x.report.status === "pending").length;
      const td = "padding:6px 10px;border:1px solid #e5e7eb;text-align:right";
      const ok = await sendMail({
        to,
        subject: `${MAIL_TITLE.hours} – ${monthLabel(month)} – ${title}`,
        html: `<h2 style="margin:0 0 6px">${MAIL_TITLE.hours} – ${monthLabel(month)}</h2>
<p style="margin:0 0 14px;color:#4b5563">${esc(title)} &rlm;· ${files.length} דוחות${files.length ? ". כולם בקובץ PDF אחד מצורף, מוכן להדפסה." : ""}</p>
${waiting ? `<p style="color:#b91c1c"><b>${waiting} מהדוחות עוד לא אושרו על ידי המנהל/ת.</b> כשיאושרו, הדוח המאושר יישלח במייל נפרד ויחליף את הדוח שכאן.</p>` : ""}
${items.length ? `<table style="border-collapse:collapse;font-size:14px">
<tr style="background:#f9fafb"><th style="${td}">עובד/ת</th><th style="${td}">תחנה</th><th style="${td}">שעות</th><th style="${td}">עשרוני</th><th style="${td}">ימי עבודה</th><th style="${td}">מצב</th></tr>
${items.map(({ report: r, employee, station }) => `<tr><td style="${td}"><a href="${appUrl(`/hours/${r.id}`)}">${esc(employee)}</a></td><td style="${td}">${esc(station)}</td><td style="${td}">${fmtMinutes(r.total_minutes)}</td><td style="${td}">${fmtDecimal(r.total_minutes)}</td><td style="${td}">${workDays(r.entries)}</td><td style="${td}">${HOURS_STATUS[r.status].label}</td></tr>`).join("\n")}
</table>` : ""}
${missing.length ? `<p>לא הגישו דוח החודש: ${missing.map(esc).join(", ")}</p>` : ""}
<p>${button(archiveUrl(month), "לכל הטפסים, מוכנים להדפסה")}</p>`,
        attachments: files.length
          ? [{ filename: `${MAIL_TITLE.hours} ${month}.pdf`, content: await hoursPdf(...files), contentType: "application/pdf" }]
          : [],
      });
      if (ok) {
        await logMailed(admin, month, group, "hours");
        const approved = files.filter((x) => x.report.status === "approved").map((x) => x.report.id);
        if (approved.length) {
          await admin.from("hours_reports").update({ finance_pending: false, finance_sent_at: new Date().toISOString() })
            .in("id", approved).eq("status", "approved");
        }
      }
      out[group] = ok ? `sent (${files.length} reports)` : "email failed";
    } catch (e) {
      console.error("[monthly hours failed]", month, group, e);
      out[group] = "failed";
    }
  }
  return out;
}

/** Emails one approved report, with the printable PDF, to the station's finance team. */
export async function sendToFinance(admin: Admin, r: HoursReport) {
  const [{ data: emp }, { data: st }, { data: mgr }] = await Promise.all([
    admin.from("profiles").select("*").eq("id", r.employee_id).single(),
    admin.from("stations").select("*").eq("id", r.station_id).single(),
    r.manager_id ? admin.from("profiles").select("full_name").eq("id", r.manager_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  if (!emp || !st) return false; // stays finance_pending, the daily job tries again
  const employee = emp as Profile;
  const station = st as Station;
  const { data: rec } = await admin.from("finance_recipients").select("email").eq("finance_group", station.finance_group);
  const to = (rec ?? []).map((x) => x.email as string);
  if (!to.length) return false;
  const corrected = !!r.finance_sent_at;
  try {
    const pdf = await hoursPdf({ report: r, employee: employee.full_name, station: station.name, manager: mgr?.full_name ?? "" });
    const ok = await sendMail({
      to,
      subject: `${corrected ? "דוח שעות מתוקן" : "דוח שעות מאושר"} – ${employee.full_name} – ${monthLabel(r.month)} – ${station.name}`,
      html: `<p>דוח השעות של <b>${esc(employee.full_name)}</b> (${esc(station.name)}) ל${monthLabel(r.month)} אושר${mgr ? ` על ידי ${esc(mgr.full_name)}` : ""}.</p>
${corrected ? "<p><b>זהו דוח מתוקן, והוא מחליף את הדוח שנשלח קודם.</b></p>" : ""}
<p>סה״כ: <b>${fmtMinutes(r.total_minutes)} שעות</b> (${fmtDecimal(r.total_minutes)} בעשרוני) ב-${workDays(r.entries)} ימי עבודה.</p>
${managerNotesHtml(r)}
<p>הדוח המלא להדפסה מצורף כקובץ PDF.</p>
<p>${button(appUrl(`/hours/${r.id}`), "לצפייה בקונסולה")}</p>`,
      attachments: [{ filename: `דוח שעות ${employee.full_name} ${r.month}.pdf`, content: pdf, contentType: "application/pdf" }],
    });
    if (ok) await admin.from("hours_reports").update({ finance_pending: false, finance_sent_at: new Date().toISOString() }).eq("id", r.id);
    return ok;
  } catch (e) {
    console.error("[hours pdf failed]", r.id, e);
    return false;
  }
}

/** After a decision: tells the employee. */
export async function mailDecision(admin: Admin, r: HoursReport, approved: boolean) {
  const { data } = await admin.from("profiles").select("*").eq("id", r.employee_id).single();
  if (!data) return; // the decision itself is already saved
  const employee = data as Profile;
  await sendMail({
    to: employee.email,
    subject: approved ? `דוח השעות שלך אושר – ${monthLabel(r.month)}` : `דוח השעות שלך הוחזר לתיקון – ${monthLabel(r.month)}`,
    html: approved
      ? `<p>שלום ${first(employee)},</p><p>דוח השעות שלך ל${monthLabel(r.month)} אושר (${fmtMinutes(r.total_minutes)} שעות) ויישלח להנהלת החשבונות.</p>
${managerNotesHtml(r)}
<p>${button(appUrl(`/hours/${r.id}`), "לצפייה בדוח")}</p>`
      : `<p>שלום ${first(employee)},</p><p>דוח השעות שלך ל${monthLabel(r.month)} הוחזר לתיקון.</p><p>סיבה: ${esc(r.reject_reason ?? "")}</p>
<p>${button(appUrl(`/hours?month=${r.month}`), "לתיקון ושליחה מחדש")}</p>`,
  });
}

/**
 * The daily job. On the last day of the month every report that wasn't sent goes to the manager, and hourly
 * employees with an empty month get a reminder. If the job missed that day, the first three days of the next
 * month pick up drafts nobody touched since. Then finance gets the month's hours email. Also retries finance emails
 * that failed.
 */
export async function runHoursJob(today = ilToday()) {
  const admin = createAdminClient();
  const month = today.slice(0, 7);
  const lastDay = addDays(today, 1).slice(0, 7) !== month;
  const catchUp = !lastDay && Number(today.slice(8)) <= 3;
  const out = { sent: 0, reminded: 0, failed: 0, financeRetried: 0, monthly: {} as Record<string, string> };

  if (lastDay || catchUp) {
    const target = lastDay ? month : addMonths(month, -1);
    const targetEnd = monthDates(target).at(-1)!;
    const [{ data: people }, { data: reports }] = await Promise.all([
      admin.from("profiles").select("*").eq("is_hourly", true).eq("active", true),
      admin.from("hours_reports").select("*").eq("month", target),
    ]);
    const byEmployee = new Map(((reports ?? []) as HoursReport[]).map((r) => [r.employee_id, r]));
    for (const p of (people ?? []) as Profile[]) {
      const r = byEmployee.get(p.id);
      if (r && r.status !== "draft") continue;
      if (!r || r.entries.length === 0) {
        if (!lastDay) continue;
        const ok = await sendMail({
          to: p.email,
          subject: `תזכורת: דוח השעות ל${monthLabel(target)} עוד ריק`,
          html: `<p>שלום ${first(p)},</p><p>עוד לא מילאת שעות ל${monthLabel(target)}, ולכן הדוח לא נשלח לאישור. אם עבדת החודש, יש למלא ולשלוח.</p>
<p>${button(appUrl(`/hours?month=${target}`), "למילוי הדוח")}</p>`,
        });
        if (ok) out.reminded++;
        continue;
      }
      if (catchUp && ilToday(new Date(r.updated_at)) > targetEnd) continue; // being edited now: the employee sends it
      if (!(await submitReport(admin, r, p, null))) { out.failed++; continue; }
      out.sent++;
      const missing = incompleteCount(r.entries);
      await sendMail({
        to: p.email,
        subject: `דוח השעות שלך ל${monthLabel(target)} נשלח לאישור`,
        html: `<p>שלום ${first(p)},</p><p>החודש הסתיים, ודוח השעות שלך (${fmtMinutes(r.total_minutes)} שעות) נשלח אוטומטית לאישור.</p>
${missing ? `<p style="color:#b91c1c">ב-${missing} משמרות חסרה שעה, והן לא נספרו. אפשר למשוך את הדוח חזרה, להשלים ולשלוח שוב.</p>` : "<p>צריך לתקן משהו? אפשר למשוך את הדוח חזרה כל עוד לא אושר.</p>"}
<p>${button(appUrl(`/hours?month=${target}`), "לצפייה בדוח")}</p>`,
      });
    }
    out.monthly = await sendMonthlyHours(target, false);
  }

  const { data: unsent } = await admin.from("hours_reports").select("*").eq("status", "approved").eq("finance_pending", true);
  for (const r of (unsent ?? []) as HoursReport[]) {
    if (!(await waitsForMonthEnd(admin, r)) && (await sendToFinance(admin, r))) out.financeRetried++;
  }
  return out;
}
