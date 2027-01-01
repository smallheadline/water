"use server";
import { emailLanguage } from "../../../lib/email-language";
import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { z } from "zod";
import { publicClient } from "../../../lib/directory";
import { intakeToken } from "../../../lib/intake-server";
import { verifyForm } from "../../../lib/application-ticket";

export async function register(form: FormData) {
  const intake_token = intakeToken();
  const ticket_id =
    intake_token && verifyForm(intake_token, form.get("ticket"));
  const input = z
    .object({
      email: z.email().max(254),
      purpose: z.enum(["signup", "verify", "resend"]),
      website: z.literal(""),
    })
    .safeParse(Object.fromEntries(form));
  const retry = "/login/register?step=retry";
  if (!ticket_id || !input.success) redirect(retry);
  const { email, purpose } = input.data;
  const username = String(form.get("username") || "")
    .trim()
    .normalize("NFKC");
  const password = String(form.get("password") || "");
  const token = String(form.get("code") || "");
  const agreed = form.get("terms") === "v1";
  if (
    purpose === "signup" &&
    (!agreed ||
      !/^[a-z][a-z0-9_]{2,19}$/i.test(username) ||
      password.length < 12 ||
      Buffer.byteLength(password) > 72)
  )
    redirect("/login/register?step=invalid");
  let verified = false,
    invalidName = false;
  try {
    const client = publicClient();
    const grant_id = randomUUID();
    const { data, error } = await client.rpc("registration_attempt", {
      ticket_id,
      grant_id,
      email_address: email,
      intake_token,
      purpose_name: purpose,
      username: purpose === "signup" ? username : null,
      agreed,
    });
    invalidName = error?.code === "22023" && purpose === "signup";
    if (!error && data === true) {
      if (purpose === "signup") {
        const result = await client.auth.signUp({
          email,
          password,
          options: {
            data: {
              registration: grant_id,
              language: emailLanguage(form.get("language")),
            },
          },
        });
        if (result.data.session) await client.auth.signOut({ scope: "local" });
      } else if (purpose === "resend")
        await client.auth.resend({ type: "signup", email });
      else if (/^\d{6,10}$/.test(token)) {
        const result = await client.auth.verifyOtp({
          type: "signup",
          email,
          token,
        });
        verified = !!(
          !result.error &&
          result.data.user?.email_confirmed_at &&
          result.data.session
        );
        await client.auth.signOut({ scope: "local" });
      }
    }
  } catch {
    /* No upstream messages, addresses or tokens. */
  }
  if (invalidName) redirect("/login/register?step=name");
  redirect(
    verified
      ? "/login?status=verified"
      : "/login/register?step=" + (purpose === "verify" ? "expired" : "sent"),
  );
}
