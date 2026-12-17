import type { FinanceDocType } from "./types";

export const DOC_TYPES: Record<FinanceDocType, { label: string; needsDates: boolean }> = {
  form101: { label: "טופס 101", needsDates: false },
  sick: { label: "אישור מחלה", needsDates: true },
  reserve: { label: "ימי מילואים", needsDates: true },
};

export const MAX_FILES = 5;
export const MAX_FILE_MB = 15;
export const MAX_TOTAL_MB = 20; // email attachment limit
export const ACCEPT = "application/pdf,image/jpeg,image/png,image/heic,image/heif,image/webp";
