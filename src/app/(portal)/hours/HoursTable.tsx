import { fmtDate } from "@/lib/dayoff";
import {
  crossesMidnight, dayLetter, entryMinutes, fmtDecimal, fmtMinutes, incompleteCount, isWeekend, reportRows, workDays, type HoursReport,
} from "@/lib/hours";

const Missing = () => <span className="font-semibold text-red-700">חסר</span>;

/** The month as a read-only table, every day of the month. */
export default function HoursTable({ r }: { r: HoursReport }) {
  const missing = incompleteCount(r.entries);
  return (
    <div className="space-y-3">
      <div className="overflow-x-auto rounded-xl border border-gray-200">
        <table className="w-full text-sm text-center">
          <thead className="bg-gray-50 text-gray-500">
            <tr>{["תאריך", "יום", "כניסה", "יציאה", "סה״כ"].map((h) => <th key={h} className="p-2 font-medium">{h}</th>)}</tr>
          </thead>
          <tbody>
            {reportRows(r.month, r.entries).map(({ date, first, entry: e }, i) => (
              <tr key={i} className={`border-t border-gray-100 ${isWeekend(date) ? "bg-gray-50" : ""} ${e ? "font-semibold" : "text-gray-400"}`}>
                <td className="p-2 whitespace-nowrap">{first && fmtDate(date)}</td>
                <td className="p-2">{first && dayLetter(date)}</td>
                <td className="p-2">{e && (e.start ?? <Missing />)}</td>
                <td className="p-2 whitespace-nowrap">{e && (e.end ?? <Missing />)}{e && crossesMidnight(e) && <span className="text-xs font-normal text-gray-500"> (למחרת)</span>}</td>
                <td className="p-2">{e && e.start && e.end && fmtMinutes(entryMinutes(e))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-gray-900 px-4 py-3 text-white">
        <span className="text-lg font-extrabold">סה״כ {fmtMinutes(r.total_minutes)} שעות</span>
        <span className="text-sm text-gray-300">{fmtDecimal(r.total_minutes)} בעשרוני · {workDays(r.entries)} ימי עבודה</span>
      </div>
      {missing > 0 && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">ב-{missing} משמרות חסרה שעת כניסה או יציאה, והן לא נספרו בסה״כ.</p>}
      {r.notes && <p className="rounded-xl bg-gray-50 px-4 py-3 text-sm whitespace-pre-line"><b>הערות העובד/ת:</b> {r.notes}</p>}
      {r.manager_notes && <p className="rounded-xl bg-green-50 px-4 py-3 text-sm whitespace-pre-line"><b>הערות המנהל/ת:</b> {r.manager_notes}</p>}
    </div>
  );
}
