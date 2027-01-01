import "server-only";
import { cookies } from "next/headers";
import { publicClient, serverClient } from "./directory";

export const secure =
  process.env.NODE_ENV === "production" || !!process.env.FIELD_HTTPS_HOST;
export const cookieName = secure ? "__Host-fssp-session" : "fssp-session";
export type Role = "admin" | "volunteer";

export async function sessionToken() {
  return (await cookies()).get(cookieName)?.value;
}

export async function roleFor(token?: string): Promise<Role | null> {
  return (await identity(token))?.role ?? null;
}

async function identity(
  token?: string,
): Promise<{ role: Role; id: string } | null> {
  if (!token) return null;
  try {
    const {
      data: { user },
      error,
    } = await publicClient().auth.getUser(token);
    if (error || !user?.email_confirmed_at || user.is_anonymous) return null;
    const result = await serverClient(token)
      .from("portal_roles")
      .select("role")
      .eq("user_id", user.id)
      .maybeSingle();
    const role = result.data?.role;
    if (!result.error && (role === "admin" || role === "volunteer"))
      return { role, id: user.id };
  } catch {
    /* Auth and database failures deny access. */
  }
  return null;
}

export async function fieldSession() {
  const token = await sessionToken();
  const user = await identity(token);
  return user && token ? { ...user, client: serverClient(token) } : null;
}

export async function endSession(token: string) {
  try {
    // Supabase's scoped logout uses this user's bearer token and the publishable key.
    const { error } = await publicClient().auth.admin.signOut(token, "local");
    return !error;
  } catch {
    return false;
  }
}

export async function eligibleForOrientation(token: string) {
  const client = serverClient(token);
  return (
    (await client.rpc("can_train")).data === true ||
    typeof (await client.rpc("registration_orientation")).data === "string"
  );
}
