import Link from "next/link";
import { requireAdmin } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { ackState, openBlanks, validUntil, ACK_VALID_DAYS } from "@/lib/legal";
import { fmtDate, fmtDateTime } from "@/lib/dayoff";
import type { LegalAck, LegalDocument, Profile, Station } from "@/lib/types";
import DocForm from "./DocForm";
import { deleteDraft, requireReconfirm, setPublished } from "./actions";

export const dynamic = "force-dynamic";

export default async function AdminLegalPage() {
  await requireAdmin();
  const supabase = await createClient();
  const [{ data: d }, { data: a }, { data: p }, { data: s }] = await Promise.all([
    supabase.from("legal_documents").select("*").order("sort").order("title"),
    supabase.from("legal_acks").select("*"),
    supabase.from("profiles").select("id, full_name, station_id").eq("active", true).order("full_name"),
    supabase.from("stations").select("*").order("sort"),
  ]);
  const docs = (d ?? []) as LegalDocument[];
  const acks = (a ?? []) as LegalAck[];
  const people = (p ?? []) as Pick<Profile, "id" | "full_name" | "station_id">[];
  const stationName = new Map(((s ?? []) as Station[]).map((x) => [x.id, x.name]));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">נהלים ואישורי קריאה</h1>
        <p className="text-sm text-slate-500">
          כל עובד מתבקש לקרוא כל מסמך שפורסם ולסמן שקרא. הקונסולה לא ננעלת: תזכורת מופיעה בדף הבית ובתפריט עד שהכל נקרא.
          אישור תקף ל-{ACK_VALID_DAYS} יום ואז מתבקש שוב. כאן רואים מי עוד לא אישר.
          מסמך חדש נשמר כטיוטה עד שלוחצים &quot;פרסום לעובדים&quot;.
        </p>
      </div>

      {docs.map((doc) => {
        const byUser = new Map<string, LegalAck>();
        for (const x of acks) {
          if (x.document_id !== doc.id) continue;
          const cur = byUser.get(x.user_id);
          if (!cur || cur.acknowledged_at < x.acknowledged_at) byUser.set(x.user_id, x);
        }
        const rows = people.map((pp) => ({ pp, last: byUser.get(pp.id), state: ackState(doc, byUser.get(pp.id)) }));
        const blanks = openBlanks(doc.body);
        const ok = rows.filter((r) => r.state === "ok").length;
        return (
          <section key={doc.id} className="card space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold">{doc.title}</h2>
                <div className="text-sm text-slate-500">
                  {doc.published ? <span className="text-green-700">מפורסם</span> : <span className="text-amber-700">טיוטה</span>}
                  {" · "}גרסה {doc.version}{doc.file_name && ` · ${doc.file_name}`}
                  {doc.published && ` · אישרו ${ok} מתוך ${people.length}`}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link href={`/legal/${doc.id}`} className="btn-secondary">איך העובד רואה</Link>
                <form action={setPublished}>
                  <input type="hidden" name="id" value={doc.id} />
                  <input type="hidden" name="published" value={doc.published ? "0" : "1"} />
                  <button className={doc.published ? "btn-secondary" : "btn-primary"}>{doc.published ? "החזרה לטיוטה" : "פרסום לעובדים"}</button>
                </form>
                {doc.published && (
                  <form action={requireReconfirm}>
                    <input type="hidden" name="id" value={doc.id} />
                    <button className="btn-secondary">לבקש מכולם לאשר מחדש עכשיו</button>
                  </form>
                )}
                {!doc.published && (
                  <form action={deleteDraft}>
                    <input type="hidden" name="id" value={doc.id} />
                    <button className="text-sm text-red-600 hover:underline px-2 min-h-10">מחיקת טיוטה</button>
                  </form>
                )}
              </div>
            </div>

            {blanks.length > 0 && (
              <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
                לפני הפרסום, יש במסמך מקומות שצריך למלא: {blanks.join(" · ")}
              </p>
            )}

            <details>
              <summary className="cursor-pointer text-sm font-medium text-rose-700">עריכת המסמך</summary>
              <div className="mt-3"><DocForm doc={doc} /></div>
            </details>

            {doc.published && (
              <details>
                <summary className="cursor-pointer text-sm font-medium text-rose-700">מי אישר ({ok}/{people.length})</summary>
                <table className="mt-3 w-full text-sm">
                  <thead className="text-slate-500 text-right">
                    <tr><th className="py-1 font-medium">עובד</th><th className="font-medium">תחנה</th><th className="font-medium">סטטוס</th></tr>
                  </thead>
                  <tbody>
                    {rows.sort((x, y) => Number(x.state === "ok") - Number(y.state === "ok")).map(({ pp, last, state }) => (
                      <tr key={pp.id} className="border-t border-gray-100">
                        <td className="py-1.5">{pp.full_name}</td>
                        <td>{stationName.get(pp.station_id)}</td>
                        <td>
                          {state === "ok" && <span className="text-green-700">אושר {fmtDateTime(last!.acknowledged_at)} · עד {fmtDate(validUntil(last!).toISOString().slice(0, 10))}</span>}
                          {state === "missing" && <span className="text-amber-700">טרם אישר</span>}
                          {state === "expired" && <span className="text-amber-700">פג תוקף ({fmtDateTime(last!.acknowledged_at)})</span>}
                          {state === "new_version" && <span className="text-amber-700">אישר גרסה קודמת</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
            )}
          </section>
        );
      })}

      <section className="card max-w-3xl">
        <h2 className="text-lg font-bold mb-3">מסמך חדש</h2>
        <DocForm />
      </section>
    </div>
  );
}
