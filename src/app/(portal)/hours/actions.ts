"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { mailDecision, sendToFinance, submitReport } from "@/lib/hours-flow";
import { cleanEntries, inWindow, isMonth, submitProblem, totalMinutes, type HoursReport } from "@/lib/hours";
import { ilToday } from "@/lib/shifts";
import type { Profile } from "@/lib/types";

const SIG_PREFIX = "data:image/png;base64,";
const validSig = (s: string) => s.startsWith(SIG_PREFIX) && s.length > 200 && s.length < 400_000;

/** Stores the month as it is now. Only while it is a draft or was returned for correction. */
async function store(me: Profile, month: unknown, rawEntries: unknown, rawNotes: unknown): Promise<{ report?: HoursReport; error?: string }> {
  if (!me.is_hourly) return { error: "דוח השעות לא מופעל עבורך." };
  if (!isMonth(month) || !inWindow(month, ilToday().slice(0, 7))) return { error: "אי אפשר לערוך את החודש הזה." };
  const entries = cleanEntries(rawEntries, month);
  if (!entries) return { error: "יש שעה לא תקינה בדוח." };
  const notes = String(rawNotes ?? "").trim().slice(0, 300) || null;
  const admin = createAdminClient();
  await admin.from("hours_reports").upsert(
    { employee_id: me.id, station_id: me.station_id, month },
    { onConflict: "employee_id,month", ignoreDuplicates: true },
  );
  const { data, error } = await admin.from("hours_reports")
    .update({ entries, notes, total_minutes: totalMinutes(entries), updated_at: new Date().toISOString() })
    .eq("employee_id", me.id).eq("month", month).in("status", ["draft", "rejected"]).select("*").maybeSingle();
  if (error) return { error: "השמירה נכשלה. נסו שוב." };
  if (!data) return { error: "הדוח כבר נשלח. רעננו את הדף." };
  return { report: data as HoursReport };
}

export async function saveHours(month: string, entries: unknown, notes: string): Promise<{ error?: string }> {
  const { error } = await store(await requireProfile(), month, entries, notes);
  return { error };
}

export type SubmitState = { error?: string };

export async function submitHours(_: SubmitState, form: FormData): Promise<SubmitState> {
  const me = await requireProfile();
  const month = String(form.get("month"));
  const signature = String(form.get("signature") || "");
  let raw: unknown = null;
  try { raw = JSON.parse(String(form.get("entries"))); } catch { /* reported below as invalid */ }
  const { report, error } = await store(me, month, raw, form.get("notes"));
  if (!report) return { error };
  if (month > ilToday().slice(0, 7)) return { error: "אפשר לשלוח לאישור רק כשהחודש מתחיל." };
  const problem = submitProblem(report.entries);
  if (problem) return { error: problem };
  if (!validSig(signature)) return { error: "יש לחתום על הדוח." };

  const admin = createAdminClient();
  if (!(await submitReport(admin, report, me, signature))) return { error: "השליחה נכשלה: לא נמצא מי שיאשר את הדוח. פנו למנהל המערכת." };
  await admin.from("profiles").update({ signature }).eq("id", me.id);
  revalidatePath("/hours");
  redirect(`/hours?month=${month}&sent=1`);
}

/** The employee takes back a report that wasn't approved yet, to fix it. */
export async function withdrawHours(form: FormData) {
  const me = await requireProfile();
  const { data } = await createAdminClient().from("hours_reports")
    .update({ status: "draft", updated_at: new Date().toISOString() })
    .eq("id", String(form.get("id"))).eq("employee_id", me.id).eq("status", "pending").select("month").maybeSingle();
  revalidatePath("/hours");
  redirect(data ? `/hours?month=${data.month}` : "/hours");
}

/** The manager approves (→ finance) or returns for correction. An approved report can be returned too, if a mistake is found. */
export async function decideHours(form: FormData) {
  const me = await requireProfile();
  const id = String(form.get("id"));
  const approve = form.get("decision") === "approve";
  const admin = createAdminClient();
  const now = new Date().toISOString();

  if (approve) {
    const formSig = String(form.get("signature") || "");
    const signature = validSig(formSig) ? formSig : me.signature;
    if (!signature) redirect(`/hours/${id}?sign=1`);
    if (validSig(formSig) && formSig !== me.signature) await admin.from("profiles").update({ signature: formSig }).eq("id", me.id);
    const managerNotes = String(form.get("manager_notes") || "").trim().slice(0, 300) || null;
    // submitted_at: what is approved is exactly the version the manager was looking at.
    const { data } = await admin.from("hours_reports")
      .update({ status: "approved", manager_signature: signature, manager_notes: managerNotes, decided_at: now, finance_pending: true })
      .eq("id", id).eq("manager_id", me.id).eq("status", "pending").eq("submitted_at", String(form.get("submitted_at"))).select("*").maybeSingle();
    if (data) {
      await sendToFinance(admin, data as HoursReport);
      await mailDecision(admin, data as HoursReport, true);
    }
  } else {
    const reason = String(form.get("reason") || "").trim().slice(0, 500);
    if (!reason) redirect(`/hours/${id}?reject=1`);
    const { data } = await admin.from("hours_reports")
      .update({ status: "rejected", reject_reason: reason, manager_signature: null, manager_notes: null, decided_at: now, finance_pending: false })
      .eq("id", id).eq("manager_id", me.id).in("status", ["pending", "approved"]).select("*").maybeSingle();
    if (data) await mailDecision(admin, data as HoursReport, false);
  }
  revalidatePath("/hours");
  redirect(`/hours/${id}`);
}
