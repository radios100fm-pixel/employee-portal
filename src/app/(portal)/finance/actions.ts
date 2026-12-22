"use server";

import { revalidatePath } from "next/cache";
import { requireProfile } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { esc, sendMail } from "@/lib/email";
import { DOC_TYPES, MAX_FILES, MAX_TOTAL_MB } from "@/lib/finance";
import { fmtDate } from "@/lib/dayoff";
import type { FinanceDocType, Station } from "@/lib/types";

export type SendState = { ok?: string; error?: string };

/** Files were already uploaded by the browser to finance-docs/<my id>/...; this records and emails them. */
export async function sendFinanceDocs(_: SendState, form: FormData): Promise<SendState> {
  const me = await requireProfile();
  const stationId = String(form.get("station_id") || "");
  const docType = String(form.get("doc_type") || "") as FinanceDocType;
  const startDate = String(form.get("start_date") || "") || null;
  const endDate = String(form.get("end_date") || "") || startDate;
  const notes = String(form.get("notes") || "").trim() || null;
  let files: { path: string; name: string; size: number }[] = [];
  try { files = JSON.parse(String(form.get("files") || "[]")); } catch { /* handled below */ }

  if (!(docType in DOC_TYPES)) return { error: "יש לבחור מה מצורף." };
  if (DOC_TYPES[docType].needsDates && !startDate) return { error: "יש לבחור את התאריכים." };
  if (startDate && endDate && endDate < startDate) return { error: "תאריך הסיום לפני תאריך ההתחלה." };
  if (!Array.isArray(files) || files.length === 0) return { error: "יש לצרף לפחות קובץ אחד." };
  if (files.length > MAX_FILES || files.some((f) => typeof f.path !== "string" || !f.path.startsWith(`${me.id}/`) || f.path.includes(".."))) {
    return { error: "הקבצים אינם תקינים. נסו לצרף שוב." };
  }

  const admin = createAdminClient();
  const { data: station } = await admin.from("stations").select("*").eq("id", stationId).single();
  if (!station) return { error: "יש לבחור תחנה." };
  const { data: recipients } = await admin.from("finance_recipients").select("email").eq("finance_group", (station as Station).finance_group);
  const to = (recipients ?? []).map((r) => r.email as string);
  if (to.length === 0) return { error: "לא הוגדרו נמענים בכספים לתחנה הזו. פנו למנהל המערכת." };

  // Download what the browser uploaded, to attach it.
  const attachments: { filename: string; content: Buffer; contentType?: string }[] = [];
  let total = 0;
  for (const f of files) {
    const { data: blob, error } = await admin.storage.from("finance-docs").download(f.path);
    if (error || !blob) return { error: "אחד הקבצים לא עלה כראוי. נסו שוב." };
    const buf = Buffer.from(await blob.arrayBuffer());
    total += buf.length;
    attachments.push({ filename: String(f.name || "document").slice(0, 120), content: buf, contentType: blob.type || undefined });
  }
  const tooBig = total > MAX_TOTAL_MB * 1024 * 1024;

  const label = DOC_TYPES[docType].label;
  const dates = startDate ? (endDate && endDate !== startDate ? `${fmtDate(startDate)} – ${fmtDate(endDate)}` : fmtDate(startDate)) : null;
  const emailed = await sendMail({
    to,
    replyTo: me.email,
    subject: `${label} – ${me.full_name} – ${(station as Station).name}`,
    html: `<p><b>${esc(me.full_name)}</b> (${esc((station as Station).name)}) שלח/ה ${label}.</p>
${dates ? `<p>תאריכים: ${dates}</p>` : ""}
${notes ? `<p>הערות: ${esc(notes)}</p>` : ""}
${tooBig ? "<p>הקבצים גדולים מדי למייל. אפשר להוריד אותם מהקונסולה, בעמוד המסמכים.</p>" : `<p>מצורפים ${attachments.length} קבצים.</p>`}
<p>אפשר להשיב למייל הזה ישירות לעובד/ת.</p>`,
    attachments: tooBig ? [] : attachments,
  });

  const { error } = await admin.from("finance_documents").insert({
    employee_id: me.id, station_id: stationId, doc_type: docType,
    start_date: startDate, end_date: startDate ? endDate : null, notes,
    files: files.map((f) => ({ path: f.path, name: String(f.name).slice(0, 120), size: Number(f.size) || 0 })),
    sent_to: to, emailed,
  });
  if (error) return { error: "השמירה נכשלה. נסו שוב." };

  revalidatePath("/finance");
  const team = (station as Station).finance_group === "100" ? "הנהלת החשבונות של 100FM" : "הנהלת החשבונות של 91FM ו-89.1FM";
  return { ok: `${label} נשלח אל ${team}. עותק נשמר אצלך ברשימה.` };
}
