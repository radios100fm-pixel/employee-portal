export type Station = {
  id: string;
  name: string;
  finance_group: string;
  sort: number;
  approval_mode: "chain" | "none" | "single";
  approver_id: string | null;
};

export type Profile = {
  id: string;
  email: string;
  full_name: string;
  phone: string | null;
  station_id: string;
  manager_id: string | null;
  is_senior: boolean;
  is_ceo: boolean;
  is_admin: boolean;
  is_finance: boolean;
  is_hourly: boolean; // paid by the hour: fills a monthly hours report
  schedule_editor_stations: string[];
  signature: string | null;
  birthday: string | null;
  active: boolean;
};

export type Announcement = {
  id: string;
  title: string;
  body: string;
  station_id: string | null;
  expires_on: string | null;
  created_at: string;
};

export type DayoffStatus = "pending_manager" | "pending_ceo" | "approved" | "rejected" | "cancelled";

export type DayoffRequest = {
  id: string;
  employee_id: string;
  station_id: string;
  start_date: string;
  end_date: string;
  half_day: boolean;
  days: number;
  notes: string | null;
  employee_signature: string;
  status: DayoffStatus;
  is_senior: boolean;
  manager_id: string | null;
  manager_signature: string | null;
  manager_decided_at: string | null;
  ceo_id: string | null;
  ceo_signature: string | null;
  ceo_decided_at: string | null;
  rejected_by: string | null;
  reject_reason: string | null;
  calendar_event_id: string | null;
  approval_mode: "chain" | "none" | "single";
  created_at: string;
};

export type FinanceDocType = "form101" | "sick" | "reserve";

export type FinanceDocument = {
  id: string;
  employee_id: string;
  station_id: string;
  doc_type: FinanceDocType;
  start_date: string | null;
  end_date: string | null;
  notes: string | null;
  files: { path: string; name: string; size: number }[];
  sent_to: string[];
  emailed: boolean;
  created_at: string;
};

export type ShowRow = {
  id: string;
  station_id: string;
  day: number; // 0 = Sunday
  start_min: number;
  duration_min: number;
  name: string;
  host: string;
  color: string;
};

export type ApprovalMode = "chain" | "none" | "single";

export type LegalDocument = {
  id: string;
  title: string;
  summary: string; // what it's about, one short line per point
  body: string;
  file_path: string | null;
  file_name: string | null;
  version: number;
  published: boolean;
  sort: number;
  updated_at: string;
};

export type LegalAck = {
  id: string;
  document_id: string;
  user_id: string;
  version: number;
  full_name: string;
  acknowledged_at: string;
};

/** Employees added before their email is known get a placeholder address (they can't log in until it's replaced). */
export const NO_EMAIL_DOMAIN = "@no-email.invalid";
export const hasRealEmail = (email: string) => !email.endsWith(NO_EMAIL_DOMAIN);
