"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { publicClient, serverClient } from "../../lib/directory";
import {
  cookieName,
  secure,
  roleFor,
  endSession,
  sessionToken,
} from "../../lib/session";

export async function login(form: FormData) {
  const email = form.get("email");
  const password = form.get("password");
  const failure = "/login?status=failed";
  if (
    typeof email !== "string" ||
    !email.trim() ||
    typeof password !== "string" ||
    !password
  )
    redirect(failure);
  let session;
  try {
    const { data } = await publicClient().auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    session = data.session;
  } catch {
    redirect(failure);
  }
  if (!session?.access_token) redirect(failure);
  const token = session.access_token;
  const role = await roleFor(token);
  const training =
    !role && (await serverClient(token).rpc("can_train")).data === true;
  const lifetime = Math.min(
    3600,
    Math.floor(session.expires_at - Date.now() / 1000),
  );
  if (
    (!role && !training) ||
    !Number.isFinite(lifetime) ||
    lifetime <= 0 ||
    token.length > 3800
  ) {
    await endSession(token);
    redirect(failure);
  }
  const previous = await sessionToken();
  if (previous && previous !== token) await endSession(previous);
  (await cookies()).set(cookieName, token, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    maxAge: lifetime,
  });
  redirect(
    training
      ? "/volunteer/onboarding"
      : role === "admin"
        ? "/admin"
        : "/volunteer",
  );
}

export async function logout() {
  const token = await sessionToken();
  (await cookies()).set(cookieName, "", {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  const done = !token || (await endSession(token));
  redirect(done ? "/login?status=out" : "/login?status=local");
}
