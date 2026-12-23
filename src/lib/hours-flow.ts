import "server-only";
import { createAdminClient } from "./supabase/admin";
import { appUrl, button, esc, sendMail } from "./email";
import { hoursPdf } from "./hours-pdf";
import {
  addMonths, fmtDecimal, fmtMinutes, incompleteCount, monthDates, monthLabel, workDays, type HoursReport,
} from "./hours";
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

/** Emails the approved report, with the printable PDF, to the station's finance team. */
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
      subject: `${corrected ? "דוח שעות מתוקן" : "דוח שעות"} – ${employee.full_name} – ${monthLabel(r.month)} – ${station.name}`,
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
      ? `<p>שלום ${first(employee)},</p><p>דוח השעות שלך ל${monthLabel(r.month)} אושר (${fmtMinutes(r.total_minutes)} שעות) והועבר להנהלת החשבונות.</p>
${managerNotesHtml(r)}
<p>${button(appUrl(`/hours/${r.id}`), "לצפייה בדוח")}</p>`
      : `<p>שלום ${first(employee)},</p><p>דוח השעות שלך ל${monthLabel(r.month)} הוחזר לתיקון.</p><p>סיבה: ${esc(r.reject_reason ?? "")}</p>
<p>${button(appUrl(`/hours?month=${r.month}`), "לתיקון ושליחה מחדש")}</p>`,
  });
}

/**
 * The daily job. On the last day of the month every report that wasn't sent goes to the manager, and hourly
 * employees with an empty month get a reminder. If the job missed that day, the first three days of the next
 * month pick up drafts nobody touched since. Also retries finance emails that failed.
 */
export async function runHoursJob(today = ilToday()) {
  const admin = createAdminClient();
  const month = today.slice(0, 7);
  const lastDay = addDays(today, 1).slice(0, 7) !== month;
  const catchUp = !lastDay && Number(today.slice(8)) <= 3;
  const out = { sent: 0, reminded: 0, failed: 0, financeRetried: 0 };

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
  }

  const { data: unsent } = await admin.from("hours_reports").select("*").eq("status", "approved").eq("finance_pending", true);
  for (const r of (unsent ?? []) as HoursReport[]) if (await sendToFinance(admin, r)) out.financeRetried++;
  return out;
}
