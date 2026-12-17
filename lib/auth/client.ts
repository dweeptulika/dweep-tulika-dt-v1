"use client";
import { createClient } from "@/lib/supabase/client";

// Defer browser-client creation until an auth action runs. This keeps static
// prerender/build workers from requiring runtime Supabase environment values.
export const authClient = new Proxy({} as ReturnType<typeof createClient>, {
  get(_target, property) {
    return Reflect.get(createClient(), property);
  },
});
