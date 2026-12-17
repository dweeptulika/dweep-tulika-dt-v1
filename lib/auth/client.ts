"use client";
import { createClient } from "@/lib/supabase/client";

// Backwards-compatible module name while the newsroom UI moves to Supabase Auth.
export const authClient = createClient();
