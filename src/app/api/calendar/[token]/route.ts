import { createAdminClient } from "@/lib/supabase/admin";

// iCal feed of approved senior-management days off. Google Calendar polls it ("From URL").
// GET /api/calendar/<token>  (token from app_settings.ceo_calendar_token)

export const dynamic = "force-dynamic";

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const ymd = (d: string) => d.replaceAll("-", "");
function nextDay(d: string) {
  const x = new Date(`${d}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + 1);
  return x.toISOString().slice(0, 10);
}
/** Lines longer than 75 octets must be folded (RFC 5545). */
function fold(line: string) {
  const bytes = Buffer.from(line, "utf8");
  if (bytes.length <= 75) return line;
  const parts: string[] = [];
  let cur = "";
  for (const ch of line) {
    if (Buffer.byteLength(cur + ch, "utf8") > (parts.length ? 74 : 75)) { parts.push(cur); cur = ""; }
    cur += ch;
  }
  parts.push(cur);
  return parts.join("\r\n ");
}

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const admin = createAdminClient();
  const { data: setting } = await admin.from("app_settings").select("value").eq("key", "ceo_calendar_token").maybeSingle();
  if (!setting?.value || token.replace(/\.ics$/, "") !== setting.value) return new Response("Not found", { status: 404 });

  const since = new Date(Date.now() - 365 * 86400_000).toISOString().slice(0, 10);
  const { data: rows } = await admin.from("dayoff_requests")
    .select("id, employee_id, start_date, end_date, half_day, notes, created_at")
    .eq("status", "approved").eq("is_senior", true).gte("end_date", since).order("start_date");
  const ids = [...new Set((rows ?? []).map((r) => r.employee_id as string))];
  const { data: people } = ids.length ? await admin.from("profiles").select("id, full_name").in("id", ids) : { data: [] };
  const name = new Map((people ?? []).map((p) => [p.id as string, p.full_name as string]));

  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Radios Portal//Days off//HE", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    "X-WR-CALNAME:חופשות הנהלה בכירה", "X-WR-TIMEZONE:Asia/Jerusalem", "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
  ];
  for (const r of rows ?? []) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:${r.id}@employee-portal`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${ymd(r.start_date)}`,
      `DTEND;VALUE=DATE:${ymd(nextDay(r.end_date))}`,
      `SUMMARY:${esc(`חופשה – ${name.get(r.employee_id) ?? ""}${r.half_day ? " (חצי יום)" : ""}`)}`,
      ...(r.notes ? [`DESCRIPTION:${esc(r.notes)}`] : []),
      "TRANSP:TRANSPARENT",
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return new Response(lines.map(fold).join("\r\n") + "\r\n", {
    headers: { "Content-Type": "text/calendar; charset=utf-8", "Cache-Control": "no-store" },
  });
}
