import { PublicLanguage, LanguagePicker, Bilingual } from "../../language";
import { Guidelines } from "./guidelines";
import { redirect } from "next/navigation";
import { sessionToken } from "../../../lib/session";
import { serverClient } from "../../../lib/directory";
import { logout } from "../../login/actions";
import { SessionButton, Submit } from "../../feedback";
async function trainee() {
  const token = await sessionToken();
  if (!token) redirect("/login");
  const client = serverClient(token);
  const invited = (await client.rpc("can_train")).data === true;
  const proposed = invited
    ? null
    : (await client.rpc("registration_orientation")).data;
  if (!invited && typeof proposed !== "string") redirect("/login");
  return { client, proposed };
}
async function complete(form: FormData) {
  "use server";
  const { client, proposed } = await trainee();
  const { error } = await client.rpc(
    proposed ? "finish_registration" : "complete_training",
    {
      ...(proposed
        ? { username: String(form.get("username")).normalize("NFKC") }
        : {}),
      answers: [0, 1, 2, 3].map((i) => String(form.get(String(i)))),
      ack: form.has("agree"),
    },
  );
  redirect(error ? "/volunteer/onboarding?retry=1" : "/volunteer");
}
const questions = [
  [
    <Bilingual
      en="A business offers water only with a purchase."
      es="Un negocio ofrece agua solo con una compra."
    />,
    ["list", <Bilingual en="List it" es="Registrarlo" />],
    ["permission", <Bilingual en="Leave it out" es="Excluirlo" />],
  ],
  [
    <Bilingual
      en="A fountain pin is inaccurate."
      es="El marcador de una fuente está mal ubicado."
    />,
    [
      "measured",
      <Bilingual
        en="Repeat GPS and adjust the pin separately"
        es="Repetir el GPS y ajustar el marcador por separado"
      />,
    ],
    [
      "replace",
      <Bilingual
        en="Replace the original measurement"
        es="Sustituir la medición original"
      />,
    ],
  ],
  [
    <Bilingual
      en="Someone appears in a fountain photo."
      es="Hay alguien en la foto de una fuente."
    />,
    ["use", <Bilingual en="Submit it anyway" es="Enviar la foto" />],
    [
      "private",
      <Bilingual en="Retake it without people" es="Tomar otra sin personas" />,
    ],
  ],
  [
    <Bilingual
      en="A fountain has stopped working."
      es="Una fuente ha dejado de funcionar."
    />,
    ["report", <Bilingual en="Record the fault" es="Informar de la avería" />],
    [
      "points",
      <Bilingual
        en="Repeat visits to collect points"
        es="Repetir visitas por puntos"
      />,
    ],
  ],
] as const;
export default async function Onboarding({
  searchParams,
}: {
  searchParams: Promise<{ retry?: string }>;
}) {
  const { proposed } = await trainee();
  return (
    <PublicLanguage>
      <div className="field" role="main">
        <div className="field-wrap">
          <LanguagePicker />
          <h1>
            <Bilingual
              en="Volunteer orientation"
              es="Orientación de voluntariado"
            />
          </h1>
          <p>
            <Bilingual
              en="ARWater helps people find free drinking water in Fort Smith. FSSP reviews inspections before publication."
              es="ARWater ayuda a encontrar agua potable gratuita en Fort Smith. FSSP revisa las inspecciones antes de publicar."
            />
          </p>
          <Guidelines />
          <form action={complete}>
            {proposed && (
              <label>
                <Bilingual
                  en="Confirm a unique username"
                  es="Confirma un nombre de usuario único"
                />
                <input
                  required
                  name="username"
                  defaultValue={proposed}
                  pattern="[A-Za-z][A-Za-z0-9_]{2,19}"
                />
              </label>
            )}
            {questions.map(([question, ...options], i) => (
              <fieldset key={i}>
                <legend>{question}</legend>
                {options.map(([value, label]) => (
                  <label className="tick" key={value}>
                    <input
                      type="radio"
                      required
                      name={String(i)}
                      value={value}
                    />
                    {label}
                  </label>
                ))}
              </fieldset>
            ))}
            <label className="tick">
              <input type="checkbox" required name="agree" />
              <Bilingual
                en="I agree to follow the v1 field guidelines."
                es="Acepto las normas de campo v1."
              />
            </label>
            {(await searchParams).retry && (
              <p role="alert">
                <Bilingual
                  en="Check all four answers. If correct, choose a different username."
                  es="Revisa las respuestas. Si son correctas, elige otro nombre de usuario."
                />
              </p>
            )}
            <Submit>
              <Bilingual en="Complete orientation" es="Terminar orientación" />
            </Submit>
          </form>
          <form action={logout}>
            <SessionButton>Sign out</SessionButton>
          </form>
        </div>
      </div>
    </PublicLanguage>
  );
}
