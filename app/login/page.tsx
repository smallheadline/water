import {
  EmailLanguage,
  PublicLanguage,
  LanguagePicker,
  Bilingual as T,
} from "../language";
import { login, logout } from "./actions";
import { AccessCard } from "../portal";
import { SessionButton } from "../feedback";

import {
  eligibleForOrientation,
  roleFor,
  sessionToken,
} from "../../lib/session";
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
  if (token && (await eligibleForOrientation(token)))
    redirect("/volunteer/onboarding");
  const { status } = await searchParams;
  return (
    <PublicLanguage>
      <AccessCard
        title={<T en="Volunteer sign in" es="Acceso de voluntarios" />}
      >
        <LanguagePicker />
        {(status === "out" || status === "local") && <SignOutNotice />}
        <a href="/login/register">
          <T en="Register as a volunteer" es="Registrarme como voluntario" />
        </a>
        {status === "verified" && (
          <p role="status">
            <T
              en="Email verified. Sign in to continue."
              es="Correo verificado. Inicia sesión."
            />
          </p>
        )}
        {status === "failed" && (
          <p role="alert">
            <T
              en="Sign-in failed. Check your credentials or ask FSSP to confirm your access."
              es="No se pudo iniciar sesión. Revisa tus datos o consulta con FSSP."
            />
          </p>
        )}
        {status === "out" && (
          <p role="status">
            <T en="You’re signed out." es="Sesión cerrada." />
          </p>
        )}
        {status === "local" && (
          <p role="alert">
            <T
              en="Signed out on this device. We couldn’t confirm server sign-out."
              es="Sesión cerrada en este dispositivo. No pudimos confirmar el cierre en el servidor."
            />
          </p>
        )}
        <form action={login} className="grid gap-4">
          <EmailLanguage onlySelected />
          <label>
            <T en="Email address" es="Correo electrónico" />
            <input name="email" type="email" autoComplete="email" required />
          </label>
          <label>
            <T en="Password" es="Contraseña" />
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              required
            />
          </label>
          <SessionButton signingIn>
            <T en="Sign in" es="Iniciar sesión" />
          </SessionButton>
        </form>
        <a href="/login/password">
          <T
            en="Invitation or password recovery"
            es="Invitación o recuperación de contraseña"
          />
        </a>
        <a href="/login/register?step=verify">
          <T
            en="Verify email or resend code"
            es="Verificar correo o reenviar código"
          />
        </a>
        {token && (
          <form action={logout}>
            <SessionButton>
              <T
                en="Sign out of previous session"
                es="Cerrar sesión anterior"
              />
            </SessionButton>
          </form>
        )}
      </AccessCard>
    </PublicLanguage>
  );
}
