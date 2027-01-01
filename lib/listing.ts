import { classification, overdue, statuses, type Site } from "./water.ts";

// Use the same deadline and safety labels in search results, listings and map pins.
export function publicStatus(site: Site, es: boolean, now = Date.now()) {
  return [
    statuses[classification(site, now)][es ? 1 : 0],
    site.operationalStatus === "seasonal_unavailable" &&
      !site.seasonalConfirmed &&
      (es ? "Posible cierre estacional" : "Suspected seasonal closure"),
    site.nonpotable && (es ? "No beber" : "Do not drink"),
    overdue(site, now) && (es ? "Reinspección pendiente" : "Reinspection due"),
  ]
    .filter(Boolean)
    .join(" · ");
}

export function listingCopy(site: Site, es: boolean, now = Date.now()) {
  const status = publicStatus(site, es, now);
  const type =
    site.kind === "fountain"
      ? es
        ? "Fuente pública"
        : "Public drinking fountain"
      : es
        ? "Negocio participante"
        : "Participating business";
  const water = site.nonpotable
    ? es
      ? "Agua no potable"
      : "Nonpotable water"
    : site.potableWaterConfirmed
      ? es
        ? "Agua potable confirmada"
        : "Potable water confirmed"
      : es
        ? "Potabilidad sin confirmar"
        : "Potability unconfirmed";
  const date = new Date(site.verifiedAt).toLocaleDateString(
    es ? "es-US" : "en-US",
    { timeZone: "America/Chicago", dateStyle: "medium" },
  );
  return {
    title: [
      site.nonpotable
        ? es
          ? "No beber"
          : "Do not drink"
        : classification(site, now) === "available"
          ? es
            ? "Disponible en la última visita"
            : "Available at last check"
          : status,
      site.name,
      "Fort Smith, AR",
      "ARWater",
    ].join(" | "),
    description:
      status +
      ". " +
      water +
      " (" +
      date +
      "). " +
      site.name +
      " · " +
      type +
      " · " +
      site.address +
      ". " +
      (es ? "La disponibilidad puede cambiar." : "Availability can change."),
  };
}
