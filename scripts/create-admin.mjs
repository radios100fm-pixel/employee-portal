// Creates the first admin so someone can log in and add everyone else.
// Usage: node --env-file=.env.local scripts/create-admin.mjs email@example.com "Full Name" 100fm
import { createClient } from "@supabase/supabase-js";

const [email, fullName, station = "100fm"] = process.argv.slice(2);
if (!email || !fullName) {
  console.error('Usage: node --env-file=.env.local scripts/create-admin.mjs <email> "<full name>" [station]');
  process.exit(1);
}
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const { data, error } = await admin.auth.admin.createUser({ email: email.toLowerCase(), email_confirm: true });
if (error) throw error;
const { error: pErr } = await admin.from("profiles").insert({
  id: data.user.id, email: email.toLowerCase(), full_name: fullName, station_id: station, is_admin: true,
});
if (pErr) throw pErr;
console.log("Admin created:", email);
