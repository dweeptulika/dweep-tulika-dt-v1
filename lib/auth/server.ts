import "server-only";
import { createClient } from "@/lib/supabase/server";

// Backwards-compatible server auth entry point for any remaining callers.
export const getAuthClient = createClient;
