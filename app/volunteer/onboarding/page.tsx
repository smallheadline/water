import { PublicLanguage, LanguagePicker, Bilingual } from "../../language";
import { redirect } from "next/navigation";
import { sessionToken } from "../../../lib/session";
import { serverClient } from "../../../lib/directory";
import { logout } from "../../login/actions";
import { SessionButton, Submit } from "../../feedback";
async function trainee() {
  const token = await sessionToken();
  if (!token) redirect("/login");
  const client = serverClient(token);
  if ((await client.rpc("can_train")).data !== true) redirect("/login");
  return client;
}
async function complete(form: FormData) {
  "use server";
  const client = await trainee();
  const { error } = await client.rpc("complete_training", {
    answers: [0, 1, 2, 3].map((i) => String(form.get(String(i)))),
    ack: form.has("agree"),
  });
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
  await trainee();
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
          <section className="blank">
            <h2>
              <Bilingual en="Field guidelines · v1" es="Normas de campo · v1" />
            </h2>
            <p>
              <Bilingual
                en="Look for publicly accessible drinking fountains. Record flow and potability separately. Mark unknown if unsure. Record posted nonpotable warnings and distinguish a suspected winter closure from a confirmed one. Document damage in any season. For businesses, ask a representative to confirm participation and free water without a purchase. Respect staff, posted hours and private property. Leave if access is unsafe or uncertain."
                es="Busca fuentes públicas de agua potable. Registra el flujo y la potabilidad por separado. Si tienes dudas, elige desconocido. Registra los avisos de agua no potable y distingue un posible cierre invernal de uno confirmado. Documenta daños en cualquier época. En los negocios, pide que un representante confirme su participación y que ofrecen agua gratis sin compras. Respeta al personal, el horario y la propiedad privada. Retírate si el acceso no es seguro o tienes dudas."
              />
            </p>
            <p>
              <Bilingual
                en="Stand by the source. Repeat GPS readings for accuracy within 5 m. Correct the pin without replacing measured coordinates or accuracy. Flag uncertain positions for review."
                es="Toma varias mediciones de GPS junto a la fuente para lograr una precisión de 5 m o mejor. Ajusta el marcador sin sustituir las coordenadas ni la precisión originales. Indica si la ubicación requiere revisión."
              />
            </p>
            <p>
              <Bilingual
                en="Take a fresh photo of each fountain on every visit. Show the fixture and approach without identifiable people, plates or private details. Do not reuse photos."
                es="Toma una foto nueva de cada fuente en cada visita. Muestra la fuente y el acceso sin incluir personas identificables, matrículas ni datos privados. No reutilices fotos."
              />
            </p>
            <p>
              <Bilingual
                en="Record opening hours, entrances, steps, reachable controls and other barriers. Check whether water is working, broken, seasonally unavailable or unknown. Report what you observe. Never fabricate visits or repeat submissions for points."
                es="Anota el horario, las entradas, los escalones, los controles al alcance y las barreras. Comprueba si la fuente funciona, está averiada, no está disponible por temporada o su estado es desconocido. Registra lo que observas. Nunca inventes visitas ni repitas informes por puntos."
              />
            </p>
          </section>
          <form action={complete}>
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
                  en="Review the guidelines and check all four answers."
                  es="Revisa las normas y las cuatro respuestas."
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
