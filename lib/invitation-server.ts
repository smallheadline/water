import "server-only";
import { emailLanguage } from "./email-language";
import { createClient } from "@supabase/supabase-js";
import { publicClient } from "./directory";
// Never accept a caller-supplied destination. Only a live admin may claim a send.
export async function sendInvitation(
  client: ReturnType<typeof publicClient>,
  target: string,
  reason: string,
) {
  const { NEXT_PUBLIC_SUPABASE_URL: url } = process.env;
  const test = process.env.ARWATER_TEST_ORIGIN;
  const key = process.env.SUPABASE_INVITATION_SECRET_KEY;
  const isolated =
    !!test && /^http:\/\/127\.0\.0\.1:\d+$/.test(test) && url === test;
  if (
    !url ||
    (test ? !isolated : !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url)) ||
    !key?.startsWith("sb_secret_") ||
    key === process.env.SUPABASE_EVIDENCE_SECRET_KEY ||
    (isolated && !key.startsWith("sb_secret_fixture_"))
  )
    return "configuration";
  // This key carries full Supabase secret privileges. Never follow redirects
  // or include upstream errors, request bodies, ticket IDs or emails in logs.
  const service = createClient(url, key, {
    global: {
      fetch: async (input, init) => {
        const dest = new URL(input instanceof Request ? input.url : input);
        if (dest.origin !== new URL(url).origin)
          throw Error("Unexpected invitation destination");
        try {
          return await fetch(input, {
            ...init,
            redirect: "error",
            cache: "no-store",
            signal: AbortSignal.timeout(15000),
          });
        } catch {
          throw Error("Invitation transport failed");
        }
      },
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  const { data, error } = await client.rpc("staff_decision", {
    target,
    decision: "invite",
    reason,
  });
  if (error || !data?.attempt || !data.email) return "invalid";
  const ticket = data.attempt;
  const ready = await service.rpc("invitation_ready", { ticket });
  if (ready.error || ready.data !== true) return "failure";
  let delivered_to: string | null = null;
  try {
    if (data.existing) {
      const { error } = await publicClient().auth.resetPasswordForEmail(
        data.email,
      );
      if (!error) delivered_to = data.recipient;
    } else {
      const { data: invited, error } =
        await service.auth.admin.inviteUserByEmail(data.email, {
          data: { language: emailLanguage(data.language) },
        });
      if (!error) delivered_to = invited.user?.id ?? null;
    }
  } catch {
    /* Record failure without provider details. */
  }
  const result = await service.rpc("invitation_result", {
    ticket,
    delivered_to,
  });
  return !result.error && result.data === true && delivered_to
    ? "requested"
    : "failure";
}
