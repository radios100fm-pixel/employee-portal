import Link from "next/link";
import Icon from "@/components/Icon";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { myLegalStatus, readingMinutes, type AckState } from "@/lib/legal";
import { fmtDate } from "@/lib/dayoff";
import type { LegalDocument } from "@/lib/types";

export const dynamic = "force-dynamic";

const WHY: Partial<Record<AckState, string>> = {
  expired: "עברה שנה, זמן לרענן",
  new_version: "המסמך עודכן",
};

export default async function LegalPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const me = await requireProfile();
  const { saved } = await searchParams;
  const supabase = await createClient();
  const [items, { data: texts }] = await Promise.all([
    myLegalStatus(me.id),
    supabase.from("legal_documents").select("id, summary, body").eq("published", true),
  ]);
  const text = new Map(((texts ?? []) as Pick<LegalDocument, "id" | "summary" | "body">[]).map((t) => [t.id, t]));
  const total = items.length;
  const pending = items.filter((x) => x.state !== "ok");
  const done = total - pending.length;

  return (
    <div className="space-y-5 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold">נהלים ומסמכים</h1>
        {total === 0 && <p className="mt-1 text-slate-500">אין כרגע מסמכים.</p>}
        {pending.length > 0 && (
          <p className="mt-1 text-slate-600">כמה מסמכים שכדאי להכיר. קוראים, מסמנים שקראתם, וזהו. אפשר אחד בכל פעם, מה שסימנתם נשמר.</p>
        )}
      </div>

      {total > 0 && (
        <section className="card space-y-3" aria-live="polite">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="font-bold">
              {pending.length === 0 ? "קראת הכל, תודה!" : saved ? "נשמר, תודה!" : "ההתקדמות שלך"}
            </span>
            <span className="text-sm text-slate-500">{done} מתוך {total}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-green-500" style={{ width: `${(done / total) * 100}%` }} />
          </div>
          {pending.length === 0 && <p className="text-sm text-slate-500">המסמכים נשארים כאן, אפשר לחזור אליהם בכל זמן.</p>}
        </section>
      )}

      <ul className="space-y-3">
        {items.map(({ doc, last, state }) => {
          const t = text.get(doc.id);
          const about = (t?.summary ?? "").split("\n").filter(Boolean)[0];
          return (
            <li key={doc.id}>
              <Link href={`/legal/${doc.id}`} className="card flex items-center gap-4 hover:border-sky-300 transition">
                <span className={`h-11 w-11 flex-none rounded-2xl flex items-center justify-center ${state === "ok" ? "bg-green-100 text-green-700" : "bg-sky-100 text-sky-700"}`}>
                  <Icon name={state === "ok" ? "check" : "book"} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-bold text-gray-900">{doc.title}</span>
                  {about && <span className="block text-sm text-slate-600">{about}</span>}
                  <span className="block text-sm text-slate-500">
                    {state === "ok"
                      ? `קראת ב-${fmtDate(last!.acknowledged_at.slice(0, 10))}`
                      : [WHY[state], t?.body && `כ-${readingMinutes(t.body)} דקות קריאה`].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <span className="flex-none text-sm font-semibold text-sky-800">{state === "ok" ? "לעיון" : "לקריאה"} ←</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
