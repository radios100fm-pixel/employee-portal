"use client";

import { useActionState, useRef, useState } from "react";
import Icon from "@/components/Icon";
import { createClient } from "@/lib/supabase/client";
import { ACCEPT, DOC_TYPES, MAX_FILES, MAX_FILE_MB } from "@/lib/finance";
import type { FinanceDocType, Station } from "@/lib/types";
import { sendFinanceDocs, type SendState } from "./actions";
import DateInput from "@/components/DateInput";

type Up = { path: string; name: string; size: number };

export default function FinanceForm({ userId, stations, myStation, recipients }: {
  userId: string;
  stations: (Station & { logo: string | null })[];
  myStation: string;
  recipients: Record<string, string[]>;
}) {
  const [state, action, pending] = useActionState<SendState, FormData>(sendFinanceDocs, {});
  const [station, setStation] = useState(myStation);
  const [type, setType] = useState<FinanceDocType | "">("");
  const [files, setFiles] = useState<Up[]>([]);
  const [uploading, setUploading] = useState(false);
  const [err, setErr] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const group = stations.find((s) => s.id === station)?.finance_group ?? "";

  async function onPick(list: FileList | null) {
    if (!list?.length) return;
    setErr("");
    const picked = Array.from(list).slice(0, MAX_FILES - files.length);
    if (picked.some((f) => f.size > MAX_FILE_MB * 1024 * 1024)) { setErr(`כל קובץ עד ${MAX_FILE_MB}MB.`); return; }
    setUploading(true);
    const supabase = createClient();
    const done: Up[] = [];
    for (const f of picked) {
      const ext = f.name.includes(".") ? f.name.split(".").pop()!.toLowerCase().replace(/[^a-z0-9]/g, "") : "bin";
      const path = `${userId}/${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID()}.${ext}`;
      const { error } = await supabase.storage.from("finance-docs").upload(path, f, { contentType: f.type || undefined });
      if (error) { setErr("העלאת הקובץ נכשלה. נסו שוב."); break; }
      done.push({ path, name: f.name, size: f.size });
    }
    setFiles((x) => [...x, ...done]);
    setUploading(false);
    if (input.current) input.current.value = "";
  }

  const pill = (on: boolean) =>
    `inline-flex items-center gap-2 rounded-full border px-4 min-h-10 text-[15px] ${on ? "border-rose-600 bg-rose-600 text-white" : "border-gray-300 bg-white text-gray-700"}`;

  if (state.ok) {
    return (
      <div className="space-y-4">
        <div className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-green-800">{state.ok}</div>
        <button onClick={() => location.reload()} className="btn-secondary">שליחת מסמך נוסף</button>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="station_id" value={station} />
      <input type="hidden" name="doc_type" value={type} />
      <input type="hidden" name="files" value={JSON.stringify(files)} />

      <div className="text-sm font-semibold">התחנה שלי</div>
      <div className="flex flex-wrap gap-2">
        {stations.map((s) => (
          <button type="button" key={s.id} onClick={() => setStation(s.id)} className={`${pill(station === s.id)} ps-2`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {s.logo && <img src={s.logo} alt="" className="h-[26px] w-[26px] object-contain" />}
            {s.name}
          </button>
        ))}
      </div>

      <div className="text-sm font-semibold">מה מצורף</div>
      <div className="flex flex-wrap gap-2">
        {(Object.keys(DOC_TYPES) as FinanceDocType[]).map((k) => (
          <button type="button" key={k} onClick={() => setType(k)} className={pill(type === k)}>{DOC_TYPES[k].label}</button>
        ))}
      </div>

      {type && DOC_TYPES[type].needsDates && (
        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm font-semibold">מתאריך<DateInput name="start_date" required className="input mt-1.5 bg-gray-50" /></label>
          <label className="text-sm font-semibold">עד תאריך<DateInput name="end_date" className="input mt-1.5 bg-gray-50" /></label>
        </div>
      )}

      <label className="flex flex-col items-center gap-1.5 rounded-2xl border-2 border-dashed border-gray-300 bg-gray-50 p-6 text-center text-gray-500 cursor-pointer hover:border-rose-300">
        <Icon name="upload" className="h-8 w-8 text-gray-400" />
        <span className="font-bold text-gray-700">{uploading ? "מעלה..." : "צירוף קובץ או צילום מהטלפון"}</span>
        <span className="text-sm">PDF, JPG או PNG · עד {MAX_FILES} קבצים</span>
        <input ref={input} type="file" accept={ACCEPT} multiple className="sr-only" disabled={uploading || files.length >= MAX_FILES}
          onChange={(e) => onPick(e.target.files)} />
      </label>
      {files.length > 0 && (
        <ul className="space-y-1.5">
          {files.map((f, i) => (
            <li key={f.path} className="flex items-center justify-between rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm">
              <span className="truncate">{f.name} ✓</span>
              <button type="button" onClick={() => setFiles((x) => x.filter((_, j) => j !== i))} className="text-gray-500 hover:underline">הסרה</button>
            </li>
          ))}
        </ul>
      )}

      <label className="block text-sm font-semibold">הערות (לא חובה)<textarea name="notes" rows={2} maxLength={500} className="input mt-1.5 bg-gray-50" /></label>

      <div className="text-sm text-gray-500">יישלח אל: <span dir="ltr">{(recipients[group] ?? []).join(", ")}</span></div>
      {(err || state.error) && <p className="text-sm text-red-600">{err || state.error}</p>}
      <button disabled={pending || uploading || !type || files.length === 0} className="btn-primary w-full min-h-12 text-base font-bold">
        {pending ? "שולח..." : "שליחה לכספים"}
      </button>
    </form>
  );
}
