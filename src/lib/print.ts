import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { stationLogo } from "./logos";
import type { FinanceDocument, Station } from "./types";
import type { PrintCtx } from "@/components/print/sheets";

/** Names, stations and logos needed to render print sheets. */
export async function loadPrintCtx(client: SupabaseClient, personIds: string[]): Promise<PrintCtx> {
  const ids = [...new Set(personIds.filter(Boolean))];
  const [{ data: people }, { data: stations }] = await Promise.all([
    ids.length ? client.from("profiles").select("id, full_name").in("id", ids) : Promise.resolve({ data: [] }),
    client.from("stations").select("*"),
  ]);
  const st = (stations ?? []) as Station[];
  return {
    names: new Map((people ?? []).map((p: { id: string; full_name: string }) => [p.id, p.full_name])),
    stations: new Map(st.map((s) => [s.id, s])),
    logos: new Map(st.map((s) => [s.id, stationLogo(s.id)])),
  };
}

/** One-hour signed links for every file attached to these documents. */
export async function signedFileUrls(client: SupabaseClient, docs: FinanceDocument[]) {
  const paths = docs.flatMap((d) => d.files.map((f) => f.path));
  if (!paths.length) return new Map<string, string>();
  const { data } = await client.storage.from("finance-docs").createSignedUrls(paths, 60 * 60);
  const urls = new Map<string, string>();
  for (const s of data ?? []) if (s.path && s.signedUrl) urls.set(s.path, s.signedUrl);
  return urls;
}
