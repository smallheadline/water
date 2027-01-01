import { Bilingual } from "../../language";
export function Guidelines() {
  return (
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
  );
}
