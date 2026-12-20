"use client";
import Link from "next/link";

export default function PrintBar({ back, count }: { back: string; count?: number }) {
  return (
    <div className="no-print mx-auto max-w-[210mm] flex flex-wrap items-center justify-between gap-3 mb-4">
      <Link href={back} className="text-sm text-gray-500 hover:underline">→ חזרה</Link>
      <div className="flex items-center gap-3">
        {count !== undefined && <span className="text-sm text-gray-500">{count} דפים · כל טופס בדף נפרד</span>}
        <button onClick={() => window.print()} className="btn-primary">הדפסה / שמירה כ-PDF</button>
      </div>
    </div>
  );
}
