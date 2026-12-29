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
  const condition = conditions[site.operationalStatus];
  return site.needsReinspection
    ? "Reinspection due · Last reported: " + condition
    : condition;
}
export type Site = {
  operationalStatus: keyof typeof conditions;
  needsReinspection: boolean;
  potableWaterConfirmed: true;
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
      site.potableWaterConfirmed === true &&
      (site.kind === "business" || site.fieldVerified === true),
  );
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
        s.operationalStatus !== "working" ||
        Date.parse(s.targetAt) <= now + 14 * 86400000,
    )
    .sort((a, b) => a.targetAt.localeCompare(b.targetAt));
}
