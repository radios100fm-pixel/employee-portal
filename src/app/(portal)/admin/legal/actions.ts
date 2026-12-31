"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

function done() {
  revalidatePath("/admin/legal");
  revalidatePath("/legal");
  revalidatePath("/", "layout");
}

/** Create or edit a document. The PDF (if any) was already uploaded by the browser to legal-docs. */
export async function saveLegalDoc(form: FormData) {
  await requireAdmin();
  const id = String(form.get("id") || "");
  const title = String(form.get("title") || "").trim();
  const body = String(form.get("body") || "").trim();
  const summary = String(form.get("summary") || "").trim();
  const filePath = String(form.get("file_path") || "") || null;
  const fileName = String(form.get("file_name") || "") || null;
  const removeFile = form.get("remove_file") === "on";
  if (!title || (filePath && (!filePath.startsWith("docs/") || filePath.includes("..")))) return;
  const supabase = await createClient();

  if (!id) {
    const { count } = await supabase.from("legal_documents").select("id", { count: "exact", head: true });
    await supabase.from("legal_documents").insert({ title, summary, body, file_path: filePath, file_name: fileName, sort: count ?? 0 });
    return done();
  }
  const { data: cur } = await supabase.from("legal_documents").select("*").eq("id", id).single();
  if (!cur) return;
  const patch: Record<string, unknown> = { title, summary, body, updated_at: new Date().toISOString() };
  if (filePath) Object.assign(patch, { file_path: filePath, file_name: fileName });
  else if (removeFile) Object.assign(patch, { file_path: null, file_name: null });
  if (form.get("reconfirm") === "on") patch.version = cur.version + 1;
  await supabase.from("legal_documents").update(patch).eq("id", id);
  if ((filePath || removeFile) && cur.file_path) await supabase.storage.from("legal-docs").remove([cur.file_path]);
  done();
}

export async function setPublished(form: FormData) {
  await requireAdmin();
  const supabase = await createClient();
  await supabase.from("legal_documents")
    .update({ published: form.get("published") === "1", updated_at: new Date().toISOString() })
    .eq("id", String(form.get("id")));
  done();
}

/** Ask everyone to confirm this document again now (instead of waiting for the yearly renewal). */
export async function requireReconfirm(form: FormData) {
  await requireAdmin();
  const supabase = await createClient();
  const { data: cur } = await supabase.from("legal_documents").select("version").eq("id", String(form.get("id"))).single();
  if (!cur) return;
  await supabase.from("legal_documents").update({ version: cur.version + 1, updated_at: new Date().toISOString() }).eq("id", String(form.get("id")));
  done();
}

/** Only drafts can be deleted, so confirmation records are never lost. */
export async function deleteDraft(form: FormData) {
  await requireAdmin();
  const supabase = await createClient();
  const { data: cur } = await supabase.from("legal_documents").select("*").eq("id", String(form.get("id"))).single();
  if (!cur || cur.published) return;
  const { count } = await supabase.from("legal_acks").select("id", { count: "exact", head: true }).eq("document_id", cur.id);
  if (count) return;
  await supabase.from("legal_documents").delete().eq("id", cur.id);
  if (cur.file_path) await supabase.storage.from("legal-docs").remove([cur.file_path]);
  done();
}
