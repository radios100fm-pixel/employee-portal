import { NextResponse, type NextRequest } from "next/server";
import { financeGroups } from "@/lib/finance-access";
import { isMonth } from "@/lib/hours";
import { isPrintable, monthHours } from "@/lib/hours-flow";
import { hoursPdf } from "@/lib/hours-pdf";
import { requireProfile } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";

/** All the month's hours reports in one PDF, one page per employee. Finance only. */
export async function GET(req: NextRequest) {
  const me = await requireProfile();
  const month = req.nextUrl.searchParams.get("month");
  const group = req.nextUrl.searchParams.get("group") ?? "";
  const admin = createAdminClient();
  if (!(await financeGroups(admin, me)).includes(group)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  if (!isMonth(month)) return NextResponse.json({ error: "bad request" }, { status: 400 });
  const files = (await monthHours(admin, month, group)).items.filter(isPrintable);
  if (!files.length) return NextResponse.json({ error: "not found" }, { status: 404 });
  return new NextResponse(new Uint8Array(await hoursPdf(...files)), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="hours-${month}.pdf"; filename*=UTF-8''${encodeURIComponent(`דוחות שעות ${month}.pdf`)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
