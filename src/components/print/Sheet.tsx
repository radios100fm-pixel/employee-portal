import { fmtDateTime } from "@/lib/dayoff";

/** One A4 page for an employee's personal file: station header, title, form number, footer. */
export function Sheet({ logo, stationName, title, formNo, children }: {
  logo: string | null;
  stationName: string;
  title: string;
  formNo: string;
  children: React.ReactNode;
}) {
  return (
    <article className="sheet mx-auto bg-white text-gray-900 w-full max-w-[210mm] min-h-[270mm] p-[14mm] print:p-0 print:min-h-0 print:max-w-none shadow-sm print:shadow-none flex flex-col gap-6 text-[14px] leading-relaxed">
      <header className="flex items-start justify-between gap-4 border-b-2 border-gray-900 pb-4">
        <div>
          <div className="text-sm text-gray-500">{stationName}</div>
          <h1 className="text-[26px] font-extrabold leading-tight">{title}</h1>
          <div className="text-xs text-gray-500 mt-1">מס׳ טופס: <span dir="ltr">{formNo}</span></div>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {logo && <img src={logo} alt={stationName} className="h-20 w-20 object-contain" />}
      </header>
      <div className="flex-1 flex flex-col gap-6">{children}</div>
      <footer className="border-t border-gray-300 pt-2 text-[11px] text-gray-500 flex justify-between">
        <span>הופק מפורטל העובדים · {fmtDateTime(new Date().toISOString())}</span>
        <span>לתיק האישי</span>
      </footer>
    </article>
  );
}

export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-[13px] font-bold tracking-wide text-gray-500">{title}</h2>
      {children}
    </section>
  );
}

/** Two-column details grid: label | value. */
export function Fields({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <table className="w-full border-collapse [&_td]:border [&_td]:border-gray-300 [&_td]:px-3 [&_td]:py-2">
      <tbody>
        {rows.map(([k, v]) => (
          <tr key={k}>
            <td className="w-[38%] bg-gray-50 font-semibold">{k}</td>
            <td className="whitespace-pre-line">{v}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function SignatureBox({ role, name, at, sig }: { role: string; name?: string; at?: string | null; sig?: string | null }) {
  return (
    <div className="flex flex-col justify-end rounded-lg border border-gray-300 p-3 min-h-[34mm]">
      <div className="flex-1 flex items-end justify-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {sig && <img src={sig} alt="" className="max-h-[18mm] max-w-full object-contain" />}
      </div>
      <div className="border-t border-gray-400 mt-2 pt-1.5 text-[12px]">
        <div className="font-bold">{role}</div>
        <div>{name || "—"}</div>
        {at && <div className="text-gray-500">{fmtDateTime(at)}</div>}
      </div>
    </div>
  );
}

export function Stamp({ text, tone }: { text: string; tone: "green" | "blue" }) {
  const c = tone === "green" ? "border-green-700 text-green-700" : "border-blue-700 text-blue-700";
  return (
    <span className={`inline-block -rotate-6 rounded-md border-[3px] px-4 py-1 text-xl font-extrabold tracking-wider ${c}`}>{text}</span>
  );
}
