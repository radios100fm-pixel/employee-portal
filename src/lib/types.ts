export type Station = { id: string; name: string; finance_group: string; sort: number };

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
  schedule_editor_stations: string[];
  signature: string | null;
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
