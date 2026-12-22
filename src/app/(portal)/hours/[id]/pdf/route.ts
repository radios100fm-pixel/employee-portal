import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { hoursPdf } from "@/lib/hours-pdf";
import type { HoursReport } from "@/lib/hours";

/** The printable A4 report. Row level security decides who may open it. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireProfile();
  const { id } = await params;
  const supabase = await createClient();
  const { data } = await supabase.from("hours_reports").select("*").eq("id", id).maybeSingle();
  if (!data) return NextResponse.json({ error: "not found" }, { status: 404 });
  const r = data as HoursReport;
  const [{ data: people }, { data: station }] = await Promise.all([
    supabase.from("profiles").select("id, full_name").in("id", [r.employee_id, r.manager_id].filter(Boolean) as string[]),
    supabase.from("stations").select("name").eq("id", r.station_id).single(),
  ]);
  const name = (pid: string | null) => people?.find((p) => p.id === pid)?.full_name ?? "";
  const pdf = await hoursPdf({ report: r, employee: name(r.employee_id), station: station?.name ?? "", manager: name(r.manager_id) });
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="hours-${r.month}.pdf"; filename*=UTF-8''${encodeURIComponent(`דוח שעות ${name(r.employee_id)} ${r.month}.pdf`)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
