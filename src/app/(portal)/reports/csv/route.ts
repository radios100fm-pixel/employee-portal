import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { financeGroups } from "@/lib/finance-access";
import { buildReport, isAbsenceKind, toCsv } from "@/lib/report";
import type { Profile } from "@/lib/types";

export async function GET(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: me } = user ? await supabase.from("profiles").select("*").eq("id", user.id).single() : { data: null };
  if (!me?.active || !(me.is_finance || me.is_admin)) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const month = req.nextUrl.searchParams.get("month") ?? "";
  const group = req.nextUrl.searchParams.get("group") ?? "";
  if (!/^\d{4}-\d{2}$/.test(month) || !group) return NextResponse.json({ error: "bad request" }, { status: 400 });
  const admin = createAdminClient();
  if (!me.is_admin && !(await financeGroups(admin, me as Profile)).includes(group)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const kind = req.nextUrl.searchParams.get("kind");
  const { rows } = await buildReport(admin, month, group, isAbsenceKind(kind) ? kind : undefined);
  return new NextResponse(toCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${isAbsenceKind(kind) ? kind : "absences"}-${month}-${group}.csv"`,
    },
  });
}
