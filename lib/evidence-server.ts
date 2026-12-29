import "server-only";
import { createClient } from "@supabase/supabase-js";

// Separate from session clients. No incoming cookies, headers or user paths.
export function evidenceService() {
  const { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_EVIDENCE_SECRET_KEY: key } =
    process.env;
  if (
    !key?.startsWith("sb_secret_") ||
    !url ||
    !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$|^http:\/\/127\.0\.0\.1:\d+$/.test(
      url,
    )
  )
    return null;
  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      fetch: (input, init) =>
        fetch(input, {
          ...init,
          redirect: "error",
          cache: "no-store",
          signal: AbortSignal.timeout(60000),
        }),
    },
  });
}
