import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "./supabase/server";
import type { Profile } from "./types";

/** The signed-in employee's profile. Redirects to /login if missing or disabled. */
export async function requireProfile(): Promise<Profile> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data } = await supabase.from("profiles").select("*").eq("id", user.id).single();
  if (!data || !data.active) {
    await supabase.auth.signOut();
    redirect("/login?error=inactive");
  }
  return data as Profile;
}

export async function requireAdmin(): Promise<Profile> {
  const me = await requireProfile();
  if (!me.is_admin) redirect("/");
  return me;
}
