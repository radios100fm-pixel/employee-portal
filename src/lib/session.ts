import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "./supabase/server";
import type { Profile } from "./types";

/**
 * The signed-in employee's profile. Redirects to /login if missing or disabled.
 * cache(): the layout and the page both ask for it, but it is loaded once per request.
 * The middleware already checked the session with the auth server (getUser), so here the
 * token's signature is verified locally instead of asking the auth server again.
 */
export const requireProfile = cache(async (): Promise<Profile> => {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth) redirect("/login");
  const { data } = await supabase.from("profiles").select("*").eq("id", auth.claims.sub).single();
  if (!data || !data.active) {
    await supabase.auth.signOut();
    redirect("/login?error=inactive");
  }
  return data as Profile;
});

export async function requireAdmin(): Promise<Profile> {
  const me = await requireProfile();
  if (!me.is_admin) redirect("/");
  return me;
}
