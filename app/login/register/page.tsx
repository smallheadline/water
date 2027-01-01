import {
  EmailLanguage,
  PublicLanguage,
  LanguagePicker,
  Bilingual as T,
} from "../../language";
import { Submit } from "../../feedback";
import { issueForm } from "../../../lib/application-ticket";
import { intakeToken } from "../../../lib/intake-server";
import { register } from "./action";
import { Guidelines } from "../../volunteer/onboarding/guidelines";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Volunteer registration | ARWater",
  robots: { index: false, follow: false },
};
export default async function Register({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string; step?: string }>;
}) {
  const { step, lang } = await searchParams;
  const secret = intakeToken();
  function fields(purpose: string) {
    return (
      <>
        <input
          type="hidden"
          name="ticket"
          value={secret ? issueForm(secret) : ""}
        />
        <input type="hidden" name="purpose" value={purpose} />
        <input hidden name="website" autoComplete="off" tabIndex={-1} />
        <label>
          <T en="Email address" es="Correo electrónico" />
          <input
            required
            type="email"
            name="email"
            autoComplete="email"
            maxLength={254}
          />
        </label>
      </>
    );
  }
  return (
    <PublicLanguage
      initialLanguage={lang === "es" || lang === "en" ? lang : undefined}
    >
      <div className="field" role="main">
        <div className="field-wrap">
          <LanguagePicker />
          <a href="/login">
            <T en="Volunteer sign in" es="Iniciar sesión" />
          </a>
          <h1>
            <T en="Volunteer with ARWater" es="Voluntariado con ARWater" />
          </h1>
          {!secret ? (
            <p role="alert">
              <T
                en="Registration is unavailable."
                es="El registro no está disponible."
              />
            </p>
          ) : (
            <>
              {step === "sent" || step === "expired" || step === "verify" ? (
                <>
                  {step === "expired" ? (
                    <p role="alert">
                      <T
                        en="Code invalid or expired. Request another below."
                        es="Código incorrecto o vencido. Solicita otro abajo."
                      />
                    </p>
                  ) : (
                    <p role="status">
                      <T
                        en="If eligible, check your email for the latest code. Already registered? Sign in or reset your password."
                        es="Si corresponde, busca el último código en tu correo. Si ya tienes cuenta, inicia sesión o restablece tu contraseña."
                      />
                    </p>
                  )}
                  <form action={register}>
                    <fieldset>
                      <legend>
                        <T en="Verify email" es="Verificar correo" />
                      </legend>
                      {fields("verify")}
                      <label>
                        <T en="Email code" es="Código de verificación" />
                        <input
                          required
                          name="code"
                          autoComplete="one-time-code"
                          inputMode="numeric"
                          pattern="[0-9]{6,10}"
                        />
                      </label>
                      <Submit>
                        <T
                          en="Verify and sign in"
                          es="Verificar e iniciar sesión"
                        />
                      </Submit>
                    </fieldset>
                  </form>
                  <form action={register}>
                    <fieldset>
                      <legend>
                        <T en="New code" es="Nuevo código" />
                      </legend>
                      <p>
                        <T
                          en="Wait one minute between requests. Limit of four emails per hour."
                          es="Espera un minuto entre solicitudes. Máximo cuatro correos por hora."
                        />
                      </p>
                      {fields("resend")}
                      <Submit>
                        <T en="Resend code" es="Reenviar código" />
                      </Submit>
                    </fieldset>
                  </form>
                  <a href="/login/register">
                    <T en="Start again" es="Empezar de nuevo" />
                  </a>
                </>
              ) : (
                <>
                  <p>
                    <T
                      en="Verify your email and complete orientation to submit one observation. Once accepted, you can submit more. No membership or invitation needed."
                      es="Verifica tu correo y completa la orientación para enviar una observación. Cuando se acepte, podrás enviar más. No necesitas membresía ni invitación."
                    />
                  </p>
                  <a href="/login/register?step=verify">
                    <T
                      en="Enter or resend a verification code"
                      es="Ingresar o reenviar un código"
                    />
                  </a>
                  {step === "name" ? (
                    <p role="alert">
                      <T
                        en="Choose another username."
                        es="Elige otro nombre de usuario."
                      />
                    </p>
                  ) : (
                    step && (
                      <p role="alert">
                        <T
                          en="Check the fields and try again. The form expires after one hour."
                          es="Revisa los campos e inténtalo de nuevo. El formulario vence en una hora."
                        />
                      </p>
                    )
                  )}
                  <form action={register}>
                    <fieldset>
                      <legend>
                        <T en="Create account" es="Crear cuenta" />
                      </legend>
                      <EmailLanguage />
                      {fields("signup")}
                      <label>
                        <T en="Username" es="Nombre de usuario" />
                        <input
                          name="username"
                          required
                          autoComplete="username"
                          pattern="[A-Za-z][A-Za-z0-9_]{2,19}"
                          maxLength={20}
                        />
                      </label>
                      <small>
                        <T
                          en="Pseudonym only. Start with a letter. Use 3–20 English letters, numbers or underscores. Confirm availability during orientation."
                          es="Usa un seudónimo de 3 a 20 letras inglesas, números o guiones bajos. Empieza con una letra. Confirma su disponibilidad en la orientación."
                        />
                      </small>
                      <label>
                        <T en="Password" es="Contraseña" />
                        <input
                          type="password"
                          name="password"
                          autoComplete="new-password"
                          required
                          minLength={12}
                          maxLength={72}
                        />
                      </label>
                      <small>
                        <T
                          en="At least 12 characters, up to 72 bytes."
                          es="Mínimo 12 caracteres, máximo 72 bytes."
                        />
                      </small>
                      <Guidelines />
                      <label className="tick">
                        <input
                          type="checkbox"
                          name="terms"
                          value="v1"
                          required
                        />
                        <T
                          en="I accept the v1 field guidelines."
                          es="Acepto las normas de campo v1."
                        />
                      </label>
                      <Submit>
                        <T en="Register" es="Registrarme" />
                      </Submit>
                    </fieldset>
                  </form>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </PublicLanguage>
  );
}
