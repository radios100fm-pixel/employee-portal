import "server-only";
import { appUrl, button, esc, sendMail } from "./email";
import { createAdminClient } from "./supabase/admin";
import { dateLabel, shiftTime, type ShiftReplacement } from "./shifts";

type Kind = "assigned" | "cancelled" | "reminder";

const SUBJECT: Record<Kind, string> = {
  assigned: "את/ה נדרש/ת לשידור: החלפה בלוח השיבוצים",
  cancelled: "ההחלפה בוטלה",
  reminder: "תזכורת: מחר את/ה בשידור",
};

/** Emails the employee about a replacement. Skips free-text names (no user) and placeholder addresses. */
export async function mailShift(kind: Kind, r: ShiftReplacement, userId: string | null = r.replacement_id) {
  if (!userId) return false;
  const { data: p } = await createAdminClient().from("profiles").select("email, full_name, active").eq("id", userId).single();
  if (!p?.active) return false;
  const first = esc(p.full_name.split(" ")[0]);
  const what = `<b>${esc(r.show_name)}</b>, ${dateLabel(r.on_date)} בשעה <span dir="ltr">${shiftTime(r)}</span>`;
  const instead = r.original_host ? ` במקום ${esc(r.original_host)}` : "";
  const body = {
    assigned: `<p>שלום ${first},</p><p>שובצת לשידור ${what}${instead}.</p>${r.note ? `<p>הערה: ${esc(r.note)}</p>` : ""}
      <p>${button(appUrl("/board"), "ללוח השיבוצים")}</p><p>נא לאשר בקונסולה שראית.</p>`,
    cancelled: `<p>שלום ${first},</p><p>ההחלפה שלך ב${what} בוטלה. אין צורך להגיע.</p><p>${button(appUrl("/board"), "ללוח השיבוצים", "#475569")}</p>`,
    reminder: `<p>שלום ${first},</p><p>תזכורת: מחר את/ה בשידור ${what}${instead}.</p>${r.note ? `<p>הערה: ${esc(r.note)}</p>` : ""}
      <p>${button(appUrl("/board"), "ללוח השיבוצים")}</p>`,
  }[kind];
  return sendMail({ to: p.email, subject: SUBJECT[kind], html: body });
}
