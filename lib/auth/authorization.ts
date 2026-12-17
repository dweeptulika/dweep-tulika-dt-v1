import "server-only";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export type EditorialActor = {
  id: string;
  display_name: string;
  role: "admin" | "editor";
  auth_user_id: string;
  email: string;
};

export async function requireEditor() {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) {
    return { actor: null, supabase, response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }

  const { data: profile, error: profileError } = await supabase
    .from("editorial_profiles")
    .select("id,display_name,role")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError) {
    console.error("Could not verify newsroom editorial profile", profileError);
    return { actor: null, supabase, response: NextResponse.json({ error: "Could not verify newsroom permissions." }, { status: 503 }) };
  }

  if (!profile || !["admin", "editor"].includes(profile.role)) {
    return {
      actor: null,
      supabase,
      response: NextResponse.json({ error: "This Supabase account is not linked to an authorised newsroom profile." }, { status: 403 }),
    };
  }

  const actor: EditorialActor = {
    id: user.id,
    auth_user_id: user.id,
    display_name: profile.display_name,
    role: profile.role as "admin" | "editor",
    email: user.email || "",
  };
  return { actor, supabase, response: null };
}

export async function requireAdmin() {
  const result = await requireEditor();
  if (result.response) return result;
  if (result.actor?.role !== "admin") {
    return { ...result, actor: null, response: NextResponse.json({ error: "Administrator access required." }, { status: 403 }) };
  }
  return result;
}
