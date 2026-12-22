import { requireProfile } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { myLegalStatus, validUntil, type AckState } from "@/lib/legal";
import { fmtDate, fmtDateTime } from "@/lib/dayoff";
import { acknowledge } from "./actions";

export const dynamic = "force-dynamic";

const WHY: Record<Exclude<AckState, "ok">, string> = {
  missing: "טרם אושר",
  expired: "עברה שנה מהאישור הקודם, יש לאשר מחדש",
  new_version: "המסמך עודכן, יש לאשר מחדש",
};

export default async function LegalPage() {
  const me = await requireProfile();
  const items = await myLegalStatus(me.id);
  const pending = items.filter((x) => x.state !== "ok");

  // Short-lived links to the PDFs (the bucket is private).
  const admin = createAdminClient();
  const links = new Map<string, string>();
  await Promise.all(items.filter((x) => x.doc.file_path).map(async ({ doc }) => {
    const { data } = await admin.storage.from("legal-docs").createSignedUrl(doc.file_path!, 60 * 60);
    if (data) links.set(doc.id, data.signedUrl);
  }));

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold">נהלים ומסמכים</h1>
        {pending.length > 0 ? (
          <p className="mt-1 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900">
            לפני שממשיכים לקונסולה, יש לקרוא ולאשר {pending.length === 1 ? "את המסמך" : `את ${pending.length} המסמכים`} שלמטה. האישור נשמר לשנה.
          </p>
        ) : (
          <p className="text-sm text-slate-500">כל המסמכים אושרו. אפשר לחזור ולקרוא אותם כאן בכל זמן.</p>
        )}
      </div>

      {items.length === 0 && <p className="text-slate-500">אין כרגע מסמכים.</p>}

      {items.map(({ doc, last, state }) => (
        <section key={doc.id} className="card space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-bold">{doc.title}</h2>
            {state === "ok" ? (
              <span className="text-sm text-green-700">✓ אושר ב-{fmtDateTime(last!.acknowledged_at)} · בתוקף עד {fmtDate(validUntil(last!).toISOString().slice(0, 10))}</span>
            ) : (
              <span className="text-sm font-medium text-amber-700">{WHY[state]}</span>
            )}
          </div>
          {doc.body && (
            <div className={`whitespace-pre-line text-[15px] leading-relaxed text-slate-700 ${state === "ok" ? "max-h-40" : "max-h-[60vh]"} overflow-y-auto rounded-lg bg-gray-50 p-4`}>
              {doc.body}
            </div>
          )}
          {links.get(doc.id) && (
            <a href={links.get(doc.id)} target="_blank" rel="noopener noreferrer" className="btn-secondary inline-flex">
              פתיחת המסמך המלא ({doc.file_name || "PDF"})
            </a>
          )}
          {state !== "ok" && (
            <form action={acknowledge} className="space-y-3 border-t border-gray-100 pt-3">
              <input type="hidden" name="id" value={doc.id} />
              <input type="hidden" name="gate" value={pending.length === 1 ? "1" : "0"} />
              <label className="flex items-start gap-3 text-[15px] font-medium">
                <input type="checkbox" name="read" required className="mt-1 h-5 w-5 accent-rose-600" />
                <span>אני, {me.full_name}, קראתי והבנתי את המסמך &quot;{doc.title}&quot;.</span>
              </label>
              <button className="btn-primary">אישור</button>
            </form>
          )}
        </section>
      ))}
    </div>
  );
}
