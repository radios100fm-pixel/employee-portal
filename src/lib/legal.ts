import "server-only";
import { createClient } from "./supabase/server";
import type { LegalAck, LegalDocument } from "./types";

/** A confirmation counts for this many days, then the employee confirms again. */
export const ACK_VALID_DAYS = 365;

export type AckState = "ok" | "missing" | "expired" | "new_version";

/** Is this confirmation (the employee's latest for the document) still valid? */
export function ackState(doc: Pick<LegalDocument, "version">, last: Pick<LegalAck, "version" | "acknowledged_at"> | undefined, now = Date.now()): AckState {
  if (!last) return "missing";
  if (last.version !== doc.version) return "new_version";
  if (now - new Date(last.acknowledged_at).getTime() > ACK_VALID_DAYS * 86400_000) return "expired";
  return "ok";
}

/** Latest confirmation per document, for one employee. */
export function latestAcks(acks: LegalAck[]): Map<string, LegalAck> {
  const m = new Map<string, LegalAck>();
  for (const a of acks) {
    const cur = m.get(a.document_id);
    if (!cur || cur.acknowledged_at < a.acknowledged_at) m.set(a.document_id, a);
  }
  return m;
}

/** Published documents with the signed-in employee's status for each. */
export async function myLegalStatus(userId: string) {
  const supabase = await createClient();
  const [{ data: docs }, { data: acks }] = await Promise.all([
    supabase.from("legal_documents").select("*").eq("published", true).order("sort").order("title"),
    supabase.from("legal_acks").select("*").eq("user_id", userId),
  ]);
  const last = latestAcks((acks ?? []) as LegalAck[]);
  return ((docs ?? []) as LegalDocument[]).map((d) => ({ doc: d, last: last.get(d.id), state: ackState(d, last.get(d.id)) }));
}

export function validUntil(ack: Pick<LegalAck, "acknowledged_at">): Date {
  return new Date(new Date(ack.acknowledged_at).getTime() + ACK_VALID_DAYS * 86400_000);
}
