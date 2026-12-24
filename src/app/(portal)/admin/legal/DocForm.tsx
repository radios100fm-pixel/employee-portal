"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { LegalDocument } from "@/lib/types";
import { saveLegalDoc } from "./actions";

const MAX_MB = 20;

/** New document, or edit of an existing one. A PDF goes straight from the browser to storage. */
export default function DocForm({ doc }: { doc?: LegalDocument }) {
  const [file, setFile] = useState<{ path: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function onPick(f: File | undefined) {
    setErr("");
    if (!f) return;
    if (f.size > MAX_MB * 1024 * 1024) { setErr(`הקובץ גדול מ-${MAX_MB}MB.`); return; }
    setBusy(true);
    const ext = f.name.includes(".") ? f.name.split(".").pop()!.toLowerCase().replace(/[^a-z0-9]/g, "") : "pdf";
    const path = `docs/${crypto.randomUUID()}.${ext}`;
    const { error } = await createClient().storage.from("legal-docs").upload(path, f, { contentType: f.type || undefined });
    setBusy(false);
    if (error) { setErr("העלאת הקובץ נכשלה. נסו שוב."); return; }
    setFile({ path, name: f.name });
  }

  return (
    <form action={saveLegalDoc} className="space-y-4">
      {doc && <input type="hidden" name="id" value={doc.id} />}
      <input type="hidden" name="file_path" value={file?.path ?? ""} />
      <input type="hidden" name="file_name" value={file?.name ?? ""} />
      <label className="block">
        <span className="text-sm font-medium">שם המסמך</span>
        <input name="title" required defaultValue={doc?.title} className="input mt-1" placeholder="למשל: הודעה על מצלמות במשרדים" />
      </label>
      <label className="block">
        <span className="text-sm font-medium">בקצרה: על מה המסמך (שורה לכל נקודה, מוצג לעובד לפני הנוסח המלא)</span>
        <textarea name="summary" rows={3} defaultValue={doc?.summary} className="input mt-1" />
      </label>
      <label className="block">
        <span className="text-sm font-medium">נוסח המסמך (מוצג לעובד בקונסולה)</span>
        <textarea name="body" rows={8} defaultValue={doc?.body} className="input mt-1" placeholder="אפשר להדביק כאן את הטקסט, לצרף PDF, או את שניהם" />
        <span className="text-xs text-slate-500">כותרת: שורה שמתחילה ב-## (כותרת משנה: ###). נקודה ברשימה: שורה שמתחילה ב- -</span>
      </label>
      <div className="space-y-1">
        <span className="text-sm font-medium">קובץ PDF (לא חובה)</span>
        {doc?.file_name && !file && <div className="text-sm text-slate-600">קובץ נוכחי: {doc.file_name}</div>}
        <input type="file" accept="application/pdf,.pdf,.doc,.docx" disabled={busy} onChange={(e) => onPick(e.target.files?.[0])} className="block text-sm" />
        {busy && <div className="text-sm text-slate-500">מעלה...</div>}
        {file && <div className="text-sm text-green-700">{file.name} ✓</div>}
        {doc?.file_name && !file && (
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="remove_file" /> הסרת הקובץ הנוכחי</label>
        )}
      </div>
      {doc?.published && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="reconfirm" defaultChecked className="h-4 w-4 accent-rose-600" />
          לבקש מכל העובדים לאשר מחדש את הנוסח המעודכן
        </label>
      )}
      {err && <p className="text-sm text-red-600">{err}</p>}
      <button disabled={busy} className="btn-primary">{doc ? "שמירה" : "הוספת מסמך (כטיוטה)"}</button>
    </form>
  );
}
