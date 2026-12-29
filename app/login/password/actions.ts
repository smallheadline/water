"use server";
import { z } from "zod";
import { redirect } from "next/navigation";
import { publicClient } from "../../../lib/directory";
export async function requestCode(form: FormData) {
  const email = z.email().max(254).safeParse(form.get("email"));
  if (email.success)
    try {
      await publicClient().auth.resetPasswordForEmail(email.data);
    } catch {}
  redirect("/login/password?status=sent");
}
export async function changePassword(form: FormData) {
  const parsed = z
    .object({
      email: z.email().max(254),
      type: z.enum(["invite", "recovery"]),
      token: z.string().regex(/^\d{6,10}$/),
      password: z
        .string()
        .min(12)
        .refine((v) => Buffer.byteLength(v) <= 72),
    })
    .safeParse(Object.fromEntries(form));
  let saved = false;
  if (parsed.success) {
    const { password, ...otp } = parsed.data;
    const { auth } = publicClient();
    try {
      const { error, data } = await auth.verifyOtp(otp);
      if (!error && data.session && data.user?.email_confirmed_at) {
        saved = !(await auth.updateUser({ password })).error;
      }
    } catch {
    } finally {
      await auth.signOut({ scope: "local" }).catch(() => {});
    }
  }
  redirect("/login/password?status=" + (saved ? "done" : "failed"));
}
