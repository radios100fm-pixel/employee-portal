import "server-only";
import { cache } from "react";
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

/**
 * Published documents with the signed-in employee's status for each.
 * cache(): the layout (badge) and the page both ask, but it is loaded once per request.
 */
export const myLegalStatus = cache(async (userId: string) => {
  const supabase = await createClient();
  const [{ data: docs }, { data: acks }] = await Promise.all([
    // Without the text: this runs on every page, and the texts are long.
    supabase.from("legal_documents").select("id, title, version, sort").eq("published", true).order("sort").order("title"),
    supabase.from("legal_acks").select("*").eq("user_id", userId),
  ]);
  const last = latestAcks((acks ?? []) as LegalAck[]);
  return ((docs ?? []) as Pick<LegalDocument, "id" | "title" | "version" | "sort">[])
    .map((doc) => ({ doc, last: last.get(doc.id), state: ackState(doc, last.get(doc.id)) }));
});

export function validUntil(ack: Pick<LegalAck, "acknowledged_at">): Date {
  return new Date(new Date(ack.acknowledged_at).getTime() + ACK_VALID_DAYS * 86400_000);
}

/** Rough reading time in minutes (about 200 Hebrew words a minute). */
export function readingMinutes(body: string): number {
  return Math.max(1, Math.round(body.split(/\s+/).filter(Boolean).length / 200));
}

/** Places in the text still waiting to be filled in: [שם המעביד], XXX, dotted lines. */
export function openBlanks(body: string): string[] {
  return [...new Set(body.match(/\[[^\]\n]+\]|X{3,}|\.{6,}/g) ?? [])];
}
