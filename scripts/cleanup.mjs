import { createClient } from "@supabase/supabase-js";
import { cleanup } from "./cleanup-runner.mjs";
const { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_EVIDENCE_SECRET_KEY: key } =
  process.env;
const args = process.argv.slice(2);
if (
  !url ||
  !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url) ||
  !key?.startsWith("sb_secret_") ||
  args.length > 1 ||
  (args.length === 1 && args[0] !== "--apply")
) {
  console.error(
    "Check the hosted Supabase URL, server-only evidence key and optional --apply flag.",
  );
  process.exitCode = 1;
} else {
  const service = createClient(url, key, {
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
          signal: AbortSignal.timeout(60000),
        }),
    },
  });
  try {
    const result = await cleanup(service, args[0] === "--apply");
    console.log(result);
    if (result.failed) process.exitCode = 1;
  } catch {
    console.error(
      "Cleanup incomplete. Check configuration and retry the preview.",
    );
    process.exitCode = 1;
  }
}
