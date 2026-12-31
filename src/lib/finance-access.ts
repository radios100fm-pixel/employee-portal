import "server-only";
import type { createAdminClient } from "./supabase/admin";
import type { Profile } from "./types";

/**
 * The finance groups ('100', '91_891') this finance person handles: those whose mailbox list has their email.
 * Someone who isn't on any list gets the group of their own station. Empty for everyone who isn't finance.
 */
export async function financeGroups(admin: ReturnType<typeof createAdminClient>, me: Profile): Promise<string[]> {
  if (!me.is_finance || !me.active) return [];
  const { data: boxes } = await admin.from("finance_recipients").select("finance_group, email");
  const mine = (boxes ?? []).filter((b) => b.email.toLowerCase() === me.email.toLowerCase()).map((b) => b.finance_group as string);
  if (mine.length) return [...new Set(mine)];
  const { data: st } = await admin.from("stations").select("finance_group").eq("id", me.station_id).single();
  return st ? [st.finance_group as string] : [];
}
