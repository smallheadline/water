import { PublicLanguage, LanguagePicker, Bilingual } from "../../language";
import { AccessCard } from "../../portal";
import { Submit } from "../../feedback";
import { requestCode, changePassword } from "./actions";
export const metadata = {
  title: "Account setup | ARWater",
  robots: { index: false, follow: false },
};
export default async function Password({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string; status?: string; type?: string }>;
}) {
  const { status, type, lang } = await searchParams;
  return (
    <PublicLanguage
      initialLanguage={lang === "es" || lang === "en" ? lang : undefined}
    >
      <AccessCard
        title={
          <Bilingual
            en="Set or reset password"
            es="Crear o restablecer contraseña"
          />
        }
      >
        <LanguagePicker />
        {status === "done" ? (
          <p role="status">
            <Bilingual
              en="Password saved. Sign in to continue."
              es="Contraseña guardada. Inicia sesión para continuar."
            />
          </p>
        ) : (
          <>
            {status === "sent" && (
              <p role="status">
                <Bilingual
                  en="If eligible, check your email for a recovery code."
                  es="Si corresponde, revisa tu correo para obtener el código de recuperación."
                />
              </p>
            )}
            {status === "failed" && (
              <p role="alert">
                <Bilingual
                  en="Could not save password. Check your code or request a new one."
                  es="No se guardó la contraseña. Revisa el código o solicita otro."
                />
              </p>
            )}
            <form action={changePassword} className="grid gap-3">
              <label>
                <Bilingual en="Email" es="Correo electrónico" />
                <input
                  type="email"
                  required
                  name="email"
                  autoComplete="email"
                />
              </label>
              <label>
                <Bilingual en="Code type" es="Tipo de código" />
                <select
                  className="w-full border p-2"
                  name="type"
                  defaultValue={type === "invite" ? "invite" : "recovery"}
                >
                  <option value="invite">
                    <Bilingual en="New invitation" es="Invitación nueva" />
                  </option>
                  <option value="recovery">
                    <Bilingual
                      en="Password recovery"
                      es="Recuperación de contraseña"
                    />
                  </option>
                </select>
              </label>
              <label>
                <Bilingual en="Email code" es="Código del correo" />
                <input
                  required
                  name="token"
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  pattern="[0-9]{6,10}"
                />
              </label>
              <label>
                <Bilingual
                  en="New password (12+ characters, up to 72 bytes)"
                  es="Contraseña nueva (mínimo 12 caracteres y máximo 72 bytes)"
                />
                <input
                  type="password"
                  required
                  minLength={12}
                  maxLength={72}
                  name="password"
                  autoComplete="new-password"
                />
              </label>
              <Submit>
                <Bilingual en="Save password" es="Guardar contraseña" />
              </Submit>
            </form>
            <details>
              <summary>
                <Bilingual
                  en="Request a recovery code"
                  es="Solicitar código de recuperación"
                />
              </summary>
              <form action={requestCode} className="grid gap-3">
                <label>
                  <Bilingual en="Email" es="Correo electrónico" />
                  <input type="email" required name="email" maxLength={254} />
                </label>
                <Submit>
                  <Bilingual en="Send code" es="Enviar código" />
                </Submit>
              </form>
            </details>
          </>
        )}
        <a href="/login">
          <Bilingual en="Sign in" es="Iniciar sesión" />
        </a>
      </AccessCard>
    </PublicLanguage>
  );
}
