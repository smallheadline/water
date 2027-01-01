"use server";
import { emailLanguage } from "../../../lib/email-language";
import { intakeToken } from "../../../lib/intake-server";
import { verifyForm } from "../../../lib/application-ticket";
import { z } from "zod";
import { publicClient } from "../../../lib/directory";
export async function apply(_previous: string, form: FormData) {
  const intake_token = intakeToken();
  if (!intake_token) return "retry";
  const ticket = verifyForm(intake_token, form.get("ticket"));
  if (!ticket) return "retry";
  const input = z
    .object({
      preferred: z.string().trim().min(1).max(70),
      email: z.email().max(254),
      area: z.literal("Fort Smith"),
      membership: z.enum(["", "yes", "no"]),
      affiliation: z.string().trim().max(100),
      reason: z.string().trim().min(10).max(600),
      agree: z.literal("on"),
      website: z.literal(""),
    })
    .safeParse(Object.fromEntries(form));
  if (!input.success) return "invalid";
  try {
    const { error } = await publicClient().rpc("apply_volunteer", {
      intake_token,
      ticket,
      p: {
        ...input.data,
        agree: true,
        language: emailLanguage(form.get("language")),
      },
    });
    return error ? "retry" : "sent";
  } catch {
    return "retry";
  }
}
