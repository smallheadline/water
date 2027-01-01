import "server-only";
import { createClient } from "@supabase/supabase-js";

// Auth soft deletion and private profile storage only. Full privileges, never a user client.
export function communityService() {
  const { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_COMMUNITY_SECRET_KEY: key } =
    process.env;
  const mock = process.env.ARWATER_TEST_ORIGIN;
  if (
    !url ||
    !key?.startsWith("sb_secret_") ||
    [
      process.env.SUPABASE_EVIDENCE_SECRET_KEY,
      process.env.SUPABASE_INVITATION_SECRET_KEY,
    ].includes(key) ||
    (mock
      ? url !== mock ||
        !/^http:\/\/127\.0\.0\.1:\d+$/.test(url) ||
        !key.startsWith("sb_secret_fixture_")
      : !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url))
  )
    return null;
  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      fetch: async (input, init) => {
        if (
          new URL(input instanceof Request ? input.url : input).origin !==
          new URL(url).origin
        )
          throw Error("Unexpected destination");
        return fetch(input, {
          ...init,
          redirect: "error",
          cache: "no-store",
          signal: AbortSignal.timeout(15000),
        });
      },
    },
  });
}
export async function cleanupPictures() {
  const service = communityService();
  if (!service) return false;
  const { data, error } = await service.rpc("picture_cleanup", { done: null });
  if (error || !Array.isArray(data)) return false;
  for (const id of data) {
    if (!/^[a-f0-9-]{36}$/.test(id)) return false;
    const result = await service.storage
      .from("profile-images")
      .remove([id + ".webp"]);
    if (
      result.error ||
      (await service.rpc("picture_cleanup", { done: id })).error
    )
      return false;
  }
  return true;
}
