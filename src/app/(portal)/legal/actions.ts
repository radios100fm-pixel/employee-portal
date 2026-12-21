"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { myLegalStatus } from "@/lib/legal";

/** The employee ticked "I read and understood" on a document. */
export async function acknowledge(form: FormData) {
  const me = await requireProfile();
  if (form.get("read") !== "on") return;
  const id = String(form.get("id") || "");
  const supabase = await createClient();
  const { data: doc } = await supabase.from("legal_documents").select("id, version").eq("id", id).eq("published", true).single();
  if (!doc) return;
  await supabase.from("legal_acks").insert({ document_id: doc.id, user_id: me.id, version: doc.version, full_name: me.full_name });
  revalidatePath("/legal");
  const left = await myLegalStatus(me.id);
  if (left.every((x) => x.state === "ok") && form.get("gate") === "1") redirect("/");
}
