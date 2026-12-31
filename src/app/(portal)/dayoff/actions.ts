"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { appUrl, button, esc, sendMail } from "@/lib/email";
import { addDayOffEvent, removeEvent } from "@/lib/gcal";
import { countDays, fmtDays, fmtRange } from "@/lib/dayoff";
import type { DayoffRequest, Profile, Station } from "@/lib/types";

export type DayoffFormState = { error?: string };

const SIG_PREFIX = "data:image/png;base64,";
const validSig = (s: string) => s.startsWith(SIG_PREFIX) && s.length > 200 && s.length < 400_000;

async function getCeo(admin: ReturnType<typeof createAdminClient>) {
  const { data } = await admin.from("profiles").select("*").eq("is_ceo", true).eq("active", true).maybeSingle();
  return data as Profile | null;
}

/** `approvedBy`: the direct manager who already approved, when the request moves on to the CEO. */
async function notifyApprover(approver: Profile, employee: Profile, r: DayoffRequest, approvedBy?: Profile) {
  await sendMail({
    to: approver.email,
    subject: `בקשת חופשה לאישור – ${employee.full_name}`,
    html: `<p>שלום ${esc(approver.full_name.split(" ")[0])},</p>
<p><b>${esc(employee.full_name)}</b> ביקש/ה חופשה: <b>${fmtRange(r)}</b> (${fmtDays(r.days)}).</p>
${approvedBy ? `<p>✓ הבקשה כבר אושרה על ידי המנהל/ת הישיר/ה: <b>${esc(approvedBy.full_name)}</b>.</p>` : ""}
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

/** After final approval: CEO calendar for senior management; stations without approval notify finance now. */
async function onApproved(admin: ReturnType<typeof createAdminClient>, r: DayoffRequest, emp: Profile, station: Station) {
  if (r.is_senior) {
    const calendar_event_id = await addDayOffEvent({
      name: emp.full_name, start: r.start_date, end: r.end_date, halfDay: r.half_day, notes: r.notes,
    });
    if (calendar_event_id) await admin.from("dayoff_requests").update({ calendar_event_id }).eq("id", r.id);
  }
  if (station.approval_mode === "none") {
    const { data: rec } = await admin.from("finance_recipients").select("email").eq("finance_group", station.finance_group);
    const to = (rec ?? []).map((x) => x.email as string);
    if (to.length) {
      await sendMail({
        to,
        replyTo: emp.email,
        subject: `חופשה – ${emp.full_name} – ${station.name} – ${fmtRange(r)}`,
        html: `<p><b>${esc(emp.full_name)}</b> (${esc(station.name)}) רשם/ה חופשה: <b>${fmtRange(r)}</b> (${fmtDays(Number(r.days))}).</p>
${r.notes ? `<p>הערות: ${esc(r.notes)}</p>` : ""}
<p>${button(appUrl(`/dayoff/${r.id}`), "לצפייה בטופס")}</p>`,
      });
    }
  }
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
  const [ceo, { data: stationRow }] = await Promise.all([
    getCeo(admin),
    admin.from("stations").select("*").eq("id", me.station_id).single(),
  ]);
  const station = stationRow as Station;
  const getActive = async (id: string | null) =>
    id ? ((await admin.from("profiles").select("*").eq("id", id).eq("active", true).maybeSingle()).data as Profile | null) : null;

  // Who approves, by the station's rule:
  //  chain  → direct manager, then CEO (senior management, no manager, or manager = CEO: CEO only)
  //  single → the station's approver only (the approver's own request goes to the CEO)
  //  none   → approved on submit
  const now = new Date().toISOString();
  let status: DayoffRequest["status"];
  let approverId: string | null = null;
  if (me.is_ceo || station.approval_mode === "none") {
    status = "approved";
  } else if (station.approval_mode === "single") {
    const approver = await getActive(station.approver_id);
    if (approver && approver.id !== me.id) { status = "pending_manager"; approverId = approver.id; }
    else status = "pending_ceo";
  } else {
    const manager = await getActive(me.manager_id);
    if (me.is_senior || !manager || manager.is_ceo) status = "pending_ceo";
    else { status = "pending_manager"; approverId = manager.id; }
  }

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
    approval_mode: station.approval_mode,
    manager_id: approverId,
    status,
    ...(me.is_ceo ? { ceo_id: me.id, ceo_signature: signature, ceo_decided_at: now } : {}),
  };

  const { data, error } = await admin.from("dayoff_requests").insert(row).select("*").single();
  if (error || !data) return { error: "שמירת הבקשה נכשלה. נסו שוב." };
  await admin.from("profiles").update({ signature }).eq("id", me.id);

  const r = data as DayoffRequest;
  if (r.status === "pending_manager") {
    const approver = await getActive(approverId);
    if (approver) await notifyApprover(approver, me, r);
  }
  if (r.status === "pending_ceo" && ceo) await notifyApprover(ceo, me, r);
  if (r.status === "approved") await onApproved(admin, r, me, station);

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
  } else if (asManager && r.approval_mode !== "single") {
    await admin.from("dayoff_requests").update({
      status: "pending_ceo", manager_signature: signature, manager_decided_at: now,
    }).eq("id", id).eq("status", "pending_manager");
    const ceo = await getCeo(admin);
    if (ceo) await notifyApprover(ceo, emp, r, me);
  } else {
    // Final approval: CEO in the chain, or the station's single approver.
    const { data: stationRow } = await admin.from("stations").select("*").eq("id", r.station_id).single();
    const final = asManager
      ? { status: "approved", manager_signature: signature, manager_decided_at: now }
      : { status: "approved", ceo_id: me.id, ceo_signature: signature, ceo_decided_at: now };
    await admin.from("dayoff_requests").update(final).eq("id", id).eq("status", r.status);
    await onApproved(admin, { ...r, status: "approved" }, emp, stationRow as Station);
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
    // Tell whoever was told about the approval: finance for no-approval stations, else the final approver.
    let to: string[] = [];
    if (r.approval_mode === "none") {
      const { data: st } = await admin.from("stations").select("finance_group").eq("id", r.station_id).single();
      const { data: rec } = await admin.from("finance_recipients").select("email").eq("finance_group", st?.finance_group ?? "");
      to = (rec ?? []).map((x) => x.email as string);
    } else {
      const finalId = r.ceo_id ?? r.manager_id;
      const { data: p } = finalId ? await admin.from("profiles").select("email").eq("id", finalId).maybeSingle() : { data: null };
      if (p && finalId !== me.id) to = [p.email as string];
    }
    if (to.length) {
      await sendMail({
        to,
        subject: `חופשה בוטלה – ${me.full_name}`,
        html: `<p>${esc(me.full_name)} ביטל/ה את החופשה שאושרה ל-${fmtRange(r)}.</p>`,
      });
    }
  }
  revalidatePath("/dayoff");
  redirect(`/dayoff/${id}`);
}
