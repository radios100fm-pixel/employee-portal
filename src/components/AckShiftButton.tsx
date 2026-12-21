"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { acknowledgeShift } from "@/app/(portal)/board/actions";

/** "קיבלתי": the replacement confirms they saw the shift. */
export default function AckShiftButton({ id }: { id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button type="button" disabled={pending} className="btn-primary !py-1 !px-3 text-sm"
      onClick={() => start(async () => { await acknowledgeShift(id); router.refresh(); })}>
      קיבלתי
    </button>
  );
}
