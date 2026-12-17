import "server-only";
import crypto from "node:crypto";

// Adds all-day events to the CEO's Google Calendar using a Google service account.
// Setup: create a service account, download its JSON key, and have the CEO share their calendar
// with the service account's email ("Make changes to events").
// Env: GOOGLE_SERVICE_ACCOUNT_EMAIL, GOOGLE_SERVICE_ACCOUNT_KEY (the private key), CEO_CALENDAR_ID.

async function accessToken(): Promise<string | null> {
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const key = process.env.GOOGLE_SERVICE_ACCOUNT_KEY?.replace(/\\n/g, "\n");
  if (!email || !key || !process.env.CEO_CALENDAR_ID) return null;
  const now = Math.floor(Date.now() / 1000);
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const unsigned = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({
    iss: email, scope: "https://www.googleapis.com/auth/calendar.events",
    aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600,
  })}`;
  const sig = crypto.createSign("RSA-SHA256").update(unsigned).sign(key).toString("base64url");
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${sig}` }),
  });
  if (!res.ok) { console.error("[gcal token]", await res.text()); return null; }
  return (await res.json()).access_token;
}

const calUrl = () => `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(process.env.CEO_CALENDAR_ID!)}/events`;

function addDay(date: string) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/** Returns the event id, or null if the calendar isn't configured or the call failed. */
export async function addDayOffEvent(opts: { name: string; start: string; end: string; halfDay: boolean; notes?: string | null }) {
  try {
    const token = await accessToken();
    if (!token) return null;
    const res = await fetch(calUrl(), {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        summary: `חופשה – ${opts.name}${opts.halfDay ? " (חצי יום)" : ""}`,
        description: opts.notes || "",
        start: { date: opts.start },
        end: { date: addDay(opts.end) }, // all-day end date is exclusive
        transparency: "transparent",
      }),
    });
    if (!res.ok) { console.error("[gcal insert]", await res.text()); return null; }
    return (await res.json()).id as string;
  } catch (e) {
    console.error("[gcal insert]", e);
    return null;
  }
}

export async function removeEvent(eventId: string) {
  try {
    const token = await accessToken();
    if (!token) return;
    await fetch(`${calUrl()}/${encodeURIComponent(eventId)}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
  } catch (e) {
    console.error("[gcal delete]", e);
  }
}
