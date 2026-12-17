import { requireAdmin } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import EmployeeForm from "../EmployeeForm";
import { createEmployee } from "../actions";
import type { Profile, Station } from "@/lib/types";

export default async function NewEmployee() {
  await requireAdmin();
  const supabase = await createClient();
  const [{ data: stations }, { data: people }] = await Promise.all([
    supabase.from("stations").select("*").order("sort"),
    supabase.from("profiles").select("id, full_name, station_id").eq("active", true).order("full_name"),
  ]);
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">הוספת עובד</h1>
      <EmployeeForm action={createEmployee} stations={(stations ?? []) as Station[]} people={(people ?? []) as Profile[]} />
    </div>
  );
}
