"use client";
import { useLanguage } from "./language";
const sections = [
  [
    "Free water in Fort Smith",
    "Agua gratuita en Fort Smith",
    "Fort Smith Students for Progress (FSSP) founded ARWater with the Fort Smith Water Access Project. FSSP operates the directory for Fort Smith, Arkansas. Everyone can use it without an account. No purchase is required.",
    "Fort Smith Students for Progress (FSSP) fundó ARWater con el proyecto Fort Smith Water Access Project. FSSP gestiona el directorio de Fort Smith, Arkansas. No necesitas una cuenta ni hacer una compra.",
  ],
  [
    "How verification works",
    "Cómo verificamos",
    "Volunteers measure the location on site and document access, hours, accessibility and operating conditions. Fountains require a photo and a precise field-verified position. Businesses must confirm participation and free drinking water. Administrators review evidence, location and free access. A listed fountain may be dry or unsafe. Only “Available” means working and confirmed potable at the last current inspection. A snowflake marks a confirmed seasonal closure. A possible seasonal closure is an inference and remains unconfirmed. Background map symbols are not verified listings.",
    "El voluntariado mide la ubicación en persona y documenta el acceso, el horario, la accesibilidad y el estado. Las fuentes requieren una foto y una ubicación precisa verificada en el lugar. Los negocios deben confirmar su participación y ofrecer agua potable gratuita. La administración revisa las pruebas, la ubicación y el acceso gratuito. Una fuente registrada puede estar seca o no ser potable. Solo «Disponible» indica que funcionaba y se confirmó la potabilidad en la última inspección vigente. Un copo de nieve indica un cierre estacional confirmado. Un posible cierre es una hipótesis sin confirmar. Los símbolos del mapa base no son lugares verificados.",
  ],
  [
    "Before visiting",
    "Antes de ir",
    "Reinspection is due within 90 days of the field visit, sometimes sooner. A past-due listing needs another visit. Water may still be available. Conditions and hours can change at any time. Verification does not guarantee current availability or water quality. Respect posted closures and access restrictions.",
    "La reinspección se programa dentro de los 90 días posteriores a la visita, a veces antes. Un lugar con revisión pendiente puede seguir ofreciendo agua. Las condiciones y el horario pueden cambiar. La verificación no garantiza la disponibilidad ni la calidad actual del agua. Respeta los cierres y las restricciones de acceso.",
  ],
  [
    "Privacy",
    "Privacidad",
    "Near me calculates distance on your device. We do not save your GPS position. OpenStreetMap receives your IP address and tile requests for the area viewed. Search sends the typed public place to Photon through our server, which caches searches in memory for up to 24 hours. Walking directions open Google Maps with the destination only. Your device may save the language and public directory. We use no advertising trackers.",
    "La distancia se calcula en tu dispositivo. No guardamos tu posición GPS. OpenStreetMap recibe tu dirección IP y solicitudes del área visible. Buscar envía el texto a Photon mediante nuestro servidor, que guarda búsquedas en memoria hasta 24 horas. Las indicaciones a pie abren Google Maps solo con el destino. Tu dispositivo puede guardar el idioma y el directorio público. No usamos rastreadores publicitarios.",
  ],
  [
    "Participating businesses",
    "Negocios participantes",
    "To participate, offer free drinking water without a purchase. Tell an FSSP volunteer how visitors can request water, when it is available and any access restrictions. A business representative must confirm participation during an inspection before review.",
    "Para participar, ofrece agua potable gratuita sin exigir una compra. Explica a un voluntario de FSSP cómo pedir agua, el horario y las restricciones de acceso. Un representante debe confirmar la participación durante una inspección antes de la revisión.",
  ],
  [
    "Report an issue",
    "Informar de un problema",
    "Open a listing, select Report an issue and choose the closest category. No personal details are required. Reports go to FSSP for review and never change a listing automatically.",
    "Abre la ficha, selecciona Informar de un problema y elige la categoría más adecuada. No necesitas proporcionar datos personales. FSSP revisa los informes y estos nunca cambian una ficha automáticamente.",
  ],
];
export function Trust() {
  const { t } = useLanguage();
  return (
    <article>
      {sections.map(([heading, title, en, es], index) => (
        <section
          key={heading}
          id={heading === "Privacy" ? "privacy" : undefined}
        >
          {index === 0 ? (
            <h1>{t(heading, title)}</h1>
          ) : (
            <h2>{t(heading, title)}</h2>
          )}
          <p>{t(en, es)}</p>
        </section>
      ))}
    </article>
  );
}
