"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

/** The employee ticked "I read it" on a document. */
export async function acknowledge(form: FormData) {
  const me = await requireProfile();
  const id = String(form.get("id") || "");
  if (form.get("read") !== "on") return;
  const supabase = await createClient();
  const { data: doc } = await supabase.from("legal_documents").select("id, version").eq("id", id).eq("published", true).single();
  if (!doc) redirect("/legal");
  // The text changed while it was open: show the new text instead of confirming something unread.
  if (String(doc.version) !== form.get("version")) redirect(`/legal/${doc.id}?updated=1`);
  const { error } = await supabase.from("legal_acks").insert({ document_id: doc.id, user_id: me.id, version: doc.version, full_name: me.full_name });
  if (error) redirect(`/legal/${doc.id}?error=1`);
  revalidatePath("/", "layout");
  redirect("/legal?saved=1");
}
