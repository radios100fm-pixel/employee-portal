"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { appUrl, button, esc, sendMail } from "@/lib/email";
import { addDayOffEvent, removeEvent } from "@/lib/gcal";
import { countDays, fmtDays, fmtRange } from "@/lib/dayoff";
import type { DayoffRequest, Profile } from "@/lib/types";

export type DayoffFormState = { error?: string };

const SIG_PREFIX = "data:image/png;base64,";
const validSig = (s: string) => s.startsWith(SIG_PREFIX) && s.length > 200 && s.length < 400_000;

async function getCeo(admin: ReturnType<typeof createAdminClient>) {
  const { data } = await admin.from("profiles").select("*").eq("is_ceo", true).eq("active", true).maybeSingle();
  return data as Profile | null;
}

async function notifyApprover(approver: Profile, employee: Profile, r: DayoffRequest) {
  await sendMail({
    to: approver.email,
    subject: `בקשת חופשה לאישור – ${employee.full_name}`,
    html: `<p>שלום ${esc(approver.full_name.split(" ")[0])},</p>
<p><b>${esc(employee.full_name)}</b> ביקש/ה חופשה: <b>${fmtRange(r)}</b> (${fmtDays(r.days)}).</p>
${r.notes ? `<p>הערות: ${esc(r.notes)}</p>` : ""}
<p>${button(appUrl(`/dayoff/${r.id}`), "לאישור הבקשה")}</p>`,
  });
}

async function notifyEmployee(employee: Profile, r: DayoffRequest, approved: boolean, reason?: string | null) {
  await sendMail({
    to: employee.email,
    subject: approved ? `בקשת החופשה שלך אושרה – ${fmtRange(r)}` : `בקשת החופשה שלך נדחתה – ${fmtRange(r)}`,
    html: approved
      ? `<p>בקשת החופשה שלך ל-${fmtRange(r)} אושרה סופית. חופשה נעימה!</p><p>${button(appUrl(`/dayoff/${r.id}`), "לצפייה בבקשה")}</p>`
      : `<p>בקשת החופשה שלך ל-${fmtRange(r)} נדחתה.</p>${reason ? `<p>סיבה: ${esc(reason)}</p>` : ""}<p>${button(appUrl(`/dayoff/${r.id}`), "לצפייה בבקשה", "#374151")}</p>`,
  });
}

export async function submitDayoff(_: DayoffFormState, form: FormData): Promise<DayoffFormState> {
  const me = await requireProfile();
  const start = String(form.get("start_date") || "");
  const halfDay = form.get("half_day") === "on";
  const end = halfDay ? start : String(form.get("end_date") || start);
  const notes = String(form.get("notes") || "").trim() || null;
  const signature = String(form.get("signature") || "");

  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end)) return { error: "יש לבחור תאריכים." };
  if (end < start) return { error: "תאריך הסיום לפני תאריך ההתחלה." };
  if (countDays(start, end, false) > 60) return { error: "אפשר לבקש עד 60 ימים בבקשה אחת." };
  if (!validSig(signature)) return { error: "יש לחתום על הבקשה." };

  const admin = createAdminClient();
  const ceo = await getCeo(admin);
  const manager = me.manager_id
    ? ((await admin.from("profiles").select("*").eq("id", me.manager_id).eq("active", true).maybeSingle()).data as Profile | null)
    : null;

  // Route: CEO self-approves; senior management, people without an active manager,
  // and people whose manager is the CEO skip the manager stage.
  const now = new Date().toISOString();
  const skipManager = me.is_senior || !manager || manager.is_ceo;
  const row = {
    employee_id: me.id,
    station_id: me.station_id,
    start_date: start,
    end_date: end,
    half_day: halfDay,
    days: countDays(start, end, halfDay),
    notes,
    employee_signature: signature,
    is_senior: me.is_senior,
    manager_id: skipManager ? null : manager!.id,
    status: me.is_ceo ? "approved" : skipManager ? "pending_ceo" : "pending_manager",
    ...(me.is_ceo ? { ceo_id: me.id, ceo_signature: signature, ceo_decided_at: now } : {}),
  };

  const { data, error } = await admin.from("dayoff_requests").insert(row).select("*").single();
  if (error || !data) return { error: "שמירת הבקשה נכשלה. נסו שוב." };
  await admin.from("profiles").update({ signature }).eq("id", me.id);

  const r = data as DayoffRequest;
  if (r.status === "pending_manager") await notifyApprover(manager!, me, r);
  if (r.status === "pending_ceo" && ceo) await notifyApprover(ceo, me, r);

  revalidatePath("/dayoff");
  redirect(`/dayoff/${r.id}?sent=1`);
}

/** Approve or reject. Uses the signature in the form, or the approver's saved one. */
export async function decideDayoff(form: FormData) {
  const me = await requireProfile();
  const id = String(form.get("id"));
  const approve = form.get("decision") === "approve";
  const reason = String(form.get("reason") || "").trim() || null;
  const formSig = String(form.get("signature") || "");

  const admin = createAdminClient();
  const { data } = await admin.from("dayoff_requests").select("*").eq("id", id).single();
  const r = data as DayoffRequest | null;
  if (!r) redirect("/dayoff");

  const asManager = r.status === "pending_manager" && r.manager_id === me.id;
  const asCeo = r.status === "pending_ceo" && me.is_ceo;
  if (!asManager && !asCeo) redirect(`/dayoff/${id}`);

  const signature = validSig(formSig) ? formSig : me.signature;
  if (approve && !signature) redirect(`/dayoff/${id}?sign=1`);
  if (validSig(formSig) && formSig !== me.signature) await admin.from("profiles").update({ signature: formSig }).eq("id", me.id);

  const now = new Date().toISOString();
  const { data: employee } = await admin.from("profiles").select("*").eq("id", r.employee_id).single();
  const emp = employee as Profile;

  if (!approve) {
    await admin.from("dayoff_requests").update({
      status: "rejected", rejected_by: me.id, reject_reason: reason,
      ...(asManager ? { manager_decided_at: now } : { ceo_id: me.id, ceo_decided_at: now }),
    }).eq("id", id).eq("status", r.status);
    await notifyEmployee(emp, r, false, reason);
  } else if (asManager) {
    await admin.from("dayoff_requests").update({
      status: "pending_ceo", manager_signature: signature, manager_decided_at: now,
    }).eq("id", id).eq("status", "pending_manager");
    const ceo = await getCeo(admin);
    if (ceo) await notifyApprover(ceo, emp, r);
  } else {
    let calendar_event_id: string | null = null;
    if (r.is_senior) {
      calendar_event_id = await addDayOffEvent({
        name: emp.full_name, start: r.start_date, end: r.end_date, halfDay: r.half_day, notes: r.notes,
      });
    }
    await admin.from("dayoff_requests").update({
      status: "approved", ceo_id: me.id, ceo_signature: signature, ceo_decided_at: now, calendar_event_id,
    }).eq("id", id).eq("status", "pending_ceo");
    await notifyEmployee(emp, r, true);
  }

  revalidatePath("/dayoff");
  revalidatePath(`/dayoff/${id}`);
  const back = String(form.get("back") || "");
  redirect(back === "list" ? "/dayoff" : `/dayoff/${id}`);
}

export async function cancelDayoff(form: FormData) {
  const me = await requireProfile();
  const id = String(form.get("id"));
  const admin = createAdminClient();
  const { data } = await admin.from("dayoff_requests").select("*").eq("id", id).single();
  const r = data as DayoffRequest | null;
  if (!r || r.employee_id !== me.id || r.status === "rejected" || r.status === "cancelled") redirect(`/dayoff/${id}`);

  await admin.from("dayoff_requests").update({ status: "cancelled", calendar_event_id: null }).eq("id", id);
  if (r.calendar_event_id) await removeEvent(r.calendar_event_id);
  if (r.status === "approved") {
    const ceo = await getCeo(admin);
    if (ceo && ceo.id !== me.id) {
      await sendMail({
        to: ceo.email,
        subject: `חופשה בוטלה – ${me.full_name}`,
        html: `<p>${esc(me.full_name)} ביטל/ה את החופשה שאושרה ל-${fmtRange(r)}.</p>`,
      });
    }
  }
  revalidatePath("/dayoff");
  redirect(`/dayoff/${id}`);
}
