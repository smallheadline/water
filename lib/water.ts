export type Kind = "fountain" | "business";
export const conditions = {
  working: "Working",
  broken: "Out of service",
  seasonal_unavailable: "Seasonally unavailable",
  unknown: "Operating status unknown",
};
export function needsReinspection(
  verifiedAt: string,
  days: number,
  now = Date.now(),
) {
  return now >= Date.parse(verifiedAt) + days * 86400000;
}
export function conditionLabel(site: Site) {
  const operation =
    site.operationalStatus === "seasonal_unavailable" && !site.seasonalConfirmed
      ? "Suspected seasonal closure · Unconfirmed"
      : conditions[site.operationalStatus];
  const condition =
    operation +
    (site.nonpotable
      ? " · Do not drink"
      : site.potableWaterConfirmed
        ? ""
        : " · Potability unconfirmed");
  return overdue(site)
    ? "Reinspection due · Last reported: " + condition
    : condition;
}
export type Site = {
  // The server can veto availability. Local deadlines may expire after a sync.
  classification: Status;
  operationalStatus: keyof typeof conditions;
  needsReinspection: boolean;
  potableWaterConfirmed: boolean;
  nonpotable: boolean;
  seasonalConfirmed: boolean;
  freeWithoutPurchase: true;
  id: string;
  name: string;
  address: string;
  directions: string;
  hours: string | null;
  accessibility: string | null;
  verifiedAt: string;
  dueAt: string;
  accuracyMeters: number;
  coordinates: [number, number];
} & ({ kind: "fountain"; fieldVerified: true } | { kind: "business" });
export function filterSites(sites: Site[], kinds: Kind[]) {
  return sites.filter(
    (site) =>
      kinds.includes(site.kind) &&
      site.freeWithoutPurchase === true &&
      (site.kind === "business"
        ? site.potableWaterConfirmed === true && !site.nonpotable
        : site.fieldVerified === true),
  );
}
// Keep in sync with water_admin.sites. An inspection verifies the site,
// while availability requires a current, positive drinking-water finding.
export const statuses = {
  available: ["Available", "Disponible", "M4 12l5 5L20 6"],
  seasonal: [
    "Seasonally unavailable",
    "No disponible por temporada",
    "M12 2v20M8.8 4 12 7l3.2-3M8.8 20l3.2-3 3.2 3M3.3 7l17.4 10M3.3 17 20.7 7M3.4 10.6 7.7 9.5 6.6 5.3M17.4 18.7l-1.1-4.2 4.3-1.1M3.4 13.4l4.3 1.1-1.1 4.2M17.4 5.3l-1.1 4.2 4.3 1.1",
  ],
  broken: ["Out of service", "Fuera de servicio", "M5 5l14 14M5 19 19 5"],
  unconfirmed: [
    "Unconfirmed",
    "Sin confirmar",
    "M7 8a5 5 0 1 1 8 4q-3 1.5-3 4M12 20v.3",
  ],
} as const;
export type Status = keyof typeof statuses;
export type Filter = Status | "all";

export function overdue(site: Site, now = Date.now()) {
  return site.needsReinspection || !(Date.parse(site.dueAt) > now);
}
export function findingStatus(
  operation: string,
  potable: boolean,
  seasonalConfirmed: boolean,
  nonpotable: boolean,
): Status {
  if (operation === "broken") return "broken";
  if (operation === "seasonal_unavailable" && seasonalConfirmed === true)
    return "seasonal";
  if (operation === "working" && potable === true && !nonpotable)
    return "available";
  return "unconfirmed";
}
export function observationLabel(
  operation: keyof typeof conditions,
  basis?: string | null,
) {
  if (operation !== "seasonal_unavailable") return conditions[operation];
  return basis === "confirmed"
    ? "Seasonal closure reported confirmed"
    : basis === "suspected"
      ? "Suspected seasonal closure"
      : "Seasonal closure reported · evidence pending";
}
export function classification(site: Site, now = Date.now()): Status {
  if (overdue(site, now)) return "unconfirmed";
  const finding = findingStatus(
    site.operationalStatus,
    site.potableWaterConfirmed,
    site.seasonalConfirmed,
    site.nonpotable,
  );
  if (finding !== "available") return finding;
  return site.classification === "available" &&
    site.freeWithoutPurchase === true &&
    (site.kind === "business" || site.fieldVerified === true) &&
    Date.parse(site.verifiedAt) <= now
    ? "available"
    : "unconfirmed";
}
export type ScheduledSite = Site & { targetAt: string };
export function opportunities(
  sites: Site[],
  now = Date.now(),
  days = 21,
): ScheduledSite[] {
  return sites
    .map((s) => ({
      ...s,
      targetAt: new Date(
        Math.min(
          Date.parse(s.dueAt),
          Date.parse(s.verifiedAt) + days * 86400000,
        ),
      ).toISOString(),
    }))
    .filter(
      (s) =>
        s.needsReinspection ||
        classification(s, now) !== "available" ||
        Date.parse(s.targetAt) <= now + 14 * 86400000,
    )
    .sort((a, b) => a.targetAt.localeCompare(b.targetAt));
}
