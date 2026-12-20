import { fmtDate, fmtDateTime, fmtDays } from "@/lib/dayoff";
import { DOC_TYPES } from "@/lib/finance";
import type { DayoffRequest, FinanceDocument, Station } from "@/lib/types";
import { Fields, Section, Sheet, SignatureBox, Stamp } from "./Sheet";

export type PrintCtx = {
  names: Map<string, string>;
  stations: Map<string, Station>;
  logos: Map<string, string | null>;
};

const formNo = (id: string) => id.slice(0, 8).toUpperCase();
const range = (a: string, b: string | null) => (b && b !== a ? `${fmtDate(a)} – ${fmtDate(b)}` : fmtDate(a));
const IMAGE = /\.(jpe?g|png|webp|gif)$/i;

function daysBetween(a: string, b: string) {
  return Math.round((new Date(`${b}T00:00:00Z`).getTime() - new Date(`${a}T00:00:00Z`).getTime()) / 86_400_000) + 1;
}

/** Approved day-off request, printed as the signed form for the employee's personal file. */
export function DayoffSheet({ r, ctx }: { r: DayoffRequest; ctx: PrintCtx }) {
  const st = ctx.stations.get(r.station_id);
  const emp = ctx.names.get(r.employee_id) ?? "";
  const noApproval = r.approval_mode === "none";
  return (
    <Sheet logo={ctx.logos.get(r.station_id) ?? null} stationName={st?.name ?? ""} title="טופס בקשת חופשה" formNo={formNo(r.id)}>
      <Section title="פרטי העובד/ת">
        <Fields rows={[["שם מלא", emp], ["תחנה", st?.name ?? ""], ["תאריך הגשה", fmtDateTime(r.created_at)]]} />
      </Section>
      <Section title="פרטי ההיעדרות">
        <Fields rows={[
          ["סוג", "חופשה"],
          ["תאריכים", range(r.start_date, r.end_date)],
          ["סה״כ", fmtDays(Number(r.days))],
          ["חצי יום", r.half_day ? "כן" : "לא"],
          ["הערות", r.notes || "—"],
        ]} />
      </Section>
      <Section title="חתימות ואישורים">
        <div className="grid grid-cols-3 gap-4">
          <SignatureBox role="העובד/ת" name={emp} at={r.created_at} sig={r.employee_signature} />
          {r.manager_id && (
            <SignatureBox role={r.approval_mode === "single" ? "מאשר/ת התחנה" : "מנהל/ת ישיר/ה"} name={ctx.names.get(r.manager_id)} at={r.manager_decided_at} sig={r.manager_signature} />
          )}
          {r.ceo_id && r.ceo_decided_at && (
            <SignatureBox role="מנכ״ל" name={ctx.names.get(r.ceo_id)} at={r.ceo_decided_at} sig={r.ceo_signature} />
          )}
          {noApproval && (
            <div className="rounded-lg border border-dashed border-gray-300 p-3 text-[12px] text-gray-500 flex items-center">
              בתחנה זו חופשה אינה דורשת אישור. הבקשה הועברה ישירות להנהלת החשבונות.
            </div>
          )}
        </div>
      </Section>
      <div className="mt-auto flex justify-start">
        <Stamp text={noApproval ? "התקבל" : "מאושר"} tone={noApproval ? "blue" : "green"} />
      </div>
    </Sheet>
  );
}

/** Sick-day / reserve-duty / 101 document cover sheet, with attached photos printed underneath. */
export function FinanceDocSheet({ d, ctx, urls }: { d: FinanceDocument; ctx: PrintCtx; urls: Map<string, string> }) {
  const st = ctx.stations.get(d.station_id);
  const emp = ctx.names.get(d.employee_id) ?? "";
  const kind = DOC_TYPES[d.doc_type];
  const title = d.doc_type === "sick" ? "אישור מחלה" : d.doc_type === "reserve" ? "אישור ימי מילואים" : "טופס 101";
  const images = d.files.filter((f) => IMAGE.test(f.name));
  const others = d.files.filter((f) => !IMAGE.test(f.name));
  const rows: [string, React.ReactNode][] = [["סוג מסמך", kind.label]];
  if (d.start_date) {
    rows.push(["תאריכים", range(d.start_date, d.end_date)]);
    rows.push(["מספר ימים", String(daysBetween(d.start_date, d.end_date ?? d.start_date))]);
  }
  rows.push(["הערות", d.notes || "—"], ["התקבל בתאריך", fmtDateTime(d.created_at)], ["נשלח אל", d.sent_to.join(", ") || "—"]);
  return (
    <Sheet logo={ctx.logos.get(d.station_id) ?? null} stationName={st?.name ?? ""} title={title} formNo={formNo(d.id)}>
      <Section title="פרטי העובד/ת">
        <Fields rows={[["שם מלא", emp], ["תחנה", st?.name ?? ""]]} />
      </Section>
      <Section title="פרטי המסמך">
        <Fields rows={rows} />
      </Section>
      <Section title={`קבצים מצורפים (${d.files.length})`}>
        <ul className="list-disc pr-5 text-[13px]">
          {d.files.map((f) => (
            <li key={f.path}>
              {f.name}
              {!IMAGE.test(f.name) && <span className="text-gray-500"> · להדפסה בנפרד</span>}
              {urls.get(f.path) && <a href={urls.get(f.path)} target="_blank" rel="noreferrer" className="no-print text-rose-700 hover:underline mr-2">פתיחה</a>}
            </li>
          ))}
        </ul>
        {images.map((f) => urls.get(f.path) && (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={f.path} src={urls.get(f.path)} alt={f.name} className="mt-3 max-h-[150mm] w-auto max-w-full mx-auto border border-gray-200 break-inside-avoid" />
        ))}
        {others.length > 0 && (
          <p className="no-print text-xs text-gray-500">קובצי PDF לא מוצגים בדף הזה. לחצו &quot;פתיחה&quot; כדי להדפיס אותם.</p>
        )}
      </Section>
      <div className="mt-auto flex justify-start"><Stamp text="התקבל" tone="blue" /></div>
    </Sheet>
  );
}
