import Link from "next/link";
import { notFound } from "next/navigation";
import DocText from "@/components/DocText";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ackState, latestAcks, readingMinutes, validUntil } from "@/lib/legal";
import { fmtDate, fmtDateTime } from "@/lib/dayoff";
import type { LegalAck, LegalDocument } from "@/lib/types";
import { acknowledge } from "../actions";

export const dynamic = "force-dynamic";

export default async function LegalDocPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ updated?: string; error?: string }>;
}) {
  const me = await requireProfile();
  const { id } = await params;
  const { updated, error } = await searchParams;
  const supabase = await createClient();
  // Drafts come back only for admins (row level security), as a preview.
  const [{ data }, { data: acks }] = await Promise.all([
    supabase.from("legal_documents").select("*").eq("id", id).maybeSingle(),
    supabase.from("legal_acks").select("*").eq("user_id", me.id).eq("document_id", id),
  ]);
  if (!data) notFound();
  const doc = data as LegalDocument;
  const last = latestAcks((acks ?? []) as LegalAck[]).get(doc.id);
  const state = ackState(doc, last);
  const points = (doc.summary ?? "").split("\n").filter(Boolean);

  // Short-lived link to the PDF (the bucket is private).
  let fileUrl: string | null = null;
  if (doc.file_path) {
    const { data: signed } = await createAdminClient().storage.from("legal-docs").createSignedUrl(doc.file_path, 60 * 60);
    fileUrl = signed?.signedUrl ?? null;
  }

  return (
    <article className="mx-auto max-w-2xl space-y-5">
      <Link href="/legal" className="inline-flex min-h-10 items-center text-sm font-semibold text-sky-800 hover:underline">→ לכל המסמכים</Link>

      {!doc.published && (
        <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">טיוטה: רק מנהלי הקונסולה רואים את המסמך, עד לפרסום.</p>
      )}
      {updated && <p role="status" className="rounded-xl bg-sky-50 px-4 py-3 text-sky-900">המסמך עודכן בזמן שקראת. זה הנוסח החדש.</p>}
      {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-red-800">הסימון לא נשמר. נסו שוב בעוד רגע.</p>}

      <header className="space-y-3">
        <div>
          <h1 className="text-2xl font-extrabold text-balance">{doc.title}</h1>
          {doc.body && <p className="text-sm text-slate-500">כ-{readingMinutes(doc.body)} דקות קריאה</p>}
        </div>
        {points.length > 0 && (
          <div className="rounded-[20px] bg-sky-50 px-5 py-4 text-sky-950">
            <h2 className="font-bold">בקצרה, על מה המסמך</h2>
            <ul className="mt-1 list-disc space-y-1 ps-5">{points.map((x) => <li key={x}>{x}</li>)}</ul>
          </div>
        )}
      </header>

      {(doc.body || fileUrl) && (
        <div className="card space-y-4 sm:p-8">
          {doc.body && <DocText body={doc.body} />}
          {fileUrl && (
            <a href={fileUrl} target="_blank" rel="noopener noreferrer" className="btn-secondary min-h-11">פתיחת הקובץ ({doc.file_name || "PDF"})</a>
          )}
        </div>
      )}

      {doc.published && (state === "ok" ? (
        <p className="rounded-[20px] bg-green-50 px-5 py-4 text-green-900">
          ✓ סימנת שקראת ב-{fmtDateTime(last!.acknowledged_at)}. בתוקף עד {fmtDate(validUntil(last!).toISOString().slice(0, 10))}.
        </p>
      ) : (
        <form action={acknowledge} className="card space-y-4">
          <input type="hidden" name="id" value={doc.id} />
          <input type="hidden" name="version" value={doc.version} />
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[17px] font-medium">
            <input type="checkbox" name="read" required className="h-6 w-6 flex-none accent-green-600" />
            <span>קראתי את המסמך</span>
          </label>
          <button className="btn-primary min-h-12 w-full text-base sm:w-auto sm:px-10">שמירה</button>
          <p className="text-sm text-slate-500">יש שאלה או משהו לא ברור? אפשר לפנות למנהל/ת לפני שמסמנים.</p>
        </form>
      ))}
    </article>
  );
}
