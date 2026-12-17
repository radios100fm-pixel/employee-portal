import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import EmployeeForm from "../EmployeeForm";
import { updateEmployee } from "../actions";
import type { Profile, Station } from "@/lib/types";

export default async function EditEmployee({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const supabase = await createClient();
  const [{ data: stations }, { data: people }, { data: employee }] = await Promise.all([
    supabase.from("stations").select("*").order("sort"),
    supabase.from("profiles").select("id, full_name, station_id").eq("active", true).order("full_name"),
    supabase.from("profiles").select("*").eq("id", id).single(),
  ]);
  if (!employee) notFound();
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">עריכת עובד</h1>
      <EmployeeForm
        action={updateEmployee.bind(null, id)}
        stations={(stations ?? []) as Station[]}
        people={(people ?? []) as Profile[]}
        employee={employee as Profile}
      />
    </div>
  );
}
