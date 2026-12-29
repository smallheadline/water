import { login, logout } from "./actions";
import { AccessCard } from "../portal";
import { SessionButton } from "../feedback";
import { serverClient } from "../../lib/directory";
import { roleFor, sessionToken } from "../../lib/session";
import { redirect } from "next/navigation";
import { SignOutNotice } from "../private-guard";
export const metadata = {
  title: "Volunteer portal | ARWater",
  robots: { index: false, follow: false },
};

export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const token = await sessionToken();
  const role = await roleFor(token);
  if (role) redirect(role === "admin" ? "/admin" : "/volunteer");
  if (token && (await serverClient(token).rpc("can_train")).data === true)
    redirect("/volunteer/onboarding");
  const { status } = await searchParams;
  return (
    <AccessCard title="Volunteer sign in">
      {(status === "out" || status === "local") && <SignOutNotice />}
      <p>For volunteers and administrators.</p>
      {status === "failed" && (
        <p role="alert">
          Sign-in failed. Check your credentials or ask FSSP to confirm your
          access.
        </p>
      )}
      {status === "out" && <p role="status">You’re signed out.</p>}
      {status === "local" && (
        <p role="alert">
          Signed out on this device. We couldn’t confirm server sign-out.
        </p>
      )}
      <form action={login} className="grid gap-4">
        <label>
          Email address
          <input name="email" type="email" autoComplete="email" required />
        </label>
        <label>
          Password
          <input
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
        </label>
        <SessionButton signingIn>Sign in</SessionButton>
      </form>
      <a href="/login/password">Invitation or password recovery</a>
      <a href="/volunteer/apply">Become a volunteer</a>
      {token && (
        <form action={logout}>
          <SessionButton>Sign out of previous session</SessionButton>
        </form>
      )}
    </AccessCard>
  );
}
