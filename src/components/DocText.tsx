/**
 * A document's text, laid out right-to-left for comfortable reading. Light formatting, one paragraph per line:
 * "## " chapter · "### " section · "- " bullet · "| a | b |" table row (first row = headings).
 * Lines that open with (א) or (1), as in laws, are indented under their section.
 */

type Block =
  | { kind: "h2" | "h3" | "p" | "sub" | "subsub"; text: string }
  | { kind: "ul"; items: string[] }
  | { kind: "table"; rows: string[][] };

export function parseDoc(body: string): Block[] {
  const out: Block[] = [];
  for (const raw of body.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const last = out[out.length - 1];
    if (line.startsWith("### ")) out.push({ kind: "h3", text: line.slice(4) });
    else if (line.startsWith("## ")) out.push({ kind: "h2", text: line.slice(3) });
    else if (line.startsWith("- ")) {
      if (last?.kind === "ul") last.items.push(line.slice(2));
      else out.push({ kind: "ul", items: [line.slice(2)] });
    } else if (line.startsWith("|") && line.endsWith("|")) {
      const cells = line.slice(1, -1).split("|").map((c) => c.trim());
      if (last?.kind === "table") last.rows.push(cells);
      else out.push({ kind: "table", rows: [cells] });
    } else if (/^\([א-ת]\)/.test(line)) out.push({ kind: "sub", text: line });
    else if (/^\(\d+\)/.test(line)) out.push({ kind: "subsub", text: line });
    else out.push({ kind: "p", text: line });
  }
  return out;
}

/** "(א) text" with the marker hanging beside the text, so wrapped lines stay aligned. */
function Marked({ text, className }: { text: string; className: string }) {
  const m = text.match(/^(\([^)]+\))\s*(.*)$/)!;
  return (
    <div className={`flex gap-2 ${className}`}>
      <span className="flex-none min-w-7 text-slate-500">{m[1]}</span>
      <p className="min-w-0">{m[2]}</p>
    </div>
  );
}

export default function DocText({ body }: { body: string }) {
  const blocks = parseDoc(body);
  const chapters = blocks.flatMap((b, i) => (b.kind === "h2" ? [{ i, text: b.text }] : []));
  return (
    <div dir="rtl" lang="he" className="space-y-3 text-start text-[17px] leading-[1.75] text-slate-800 break-words">
      {chapters.length > 3 && (
        <details className="rounded-xl bg-slate-50 px-4 py-2 text-base">
          <summary className="cursor-pointer min-h-8 font-medium text-slate-700">מה יש במסמך ({chapters.length} נושאים)</summary>
          <ul className="pb-2 pt-1">
            {chapters.map((c) => (
              <li key={c.i}><a href={`#s${c.i}`} className="block py-1.5 text-sky-800 hover:underline">{c.text}</a></li>
            ))}
          </ul>
        </details>
      )}
      {blocks.map((b, i) => {
        switch (b.kind) {
          case "h2": return <h2 key={i} id={`s${i}`} className="scroll-mt-4 pt-5 text-xl font-bold text-slate-900">{b.text}</h2>;
          case "h3": return <h3 key={i} className="pt-2 font-bold text-slate-900">{b.text}</h3>;
          case "sub": return <Marked key={i} text={b.text} className="" />;
          case "subsub": return <Marked key={i} text={b.text} className="ps-6" />;
          case "ul": return (
            <ul key={i} className="list-disc space-y-1.5 ps-6 marker:text-slate-400">
              {b.items.map((x, j) => <li key={j}>{x}</li>)}
            </ul>
          );
          case "table": return (
            <div key={i} className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-start text-base">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>{b.rows[0].map((c, j) => <th key={j} className="px-3 py-2 text-start font-medium">{c}</th>)}</tr>
                </thead>
                <tbody>
                  {b.rows.slice(1).map((r, k) => (
                    <tr key={k} className="border-t border-slate-200 align-top">{r.map((c, j) => <td key={j} className="px-3 py-2">{c}</td>)}</tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
          default: return <p key={i}>{b.text}</p>;
        }
      })}
    </div>
  );
}
