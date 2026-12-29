import type { Site } from "./water";

// Both directory views pass only successful, sessionless public query results.
// Construct new plain records: never persist a Response, its headers, or GPS.
export async function saveDirectory(rows: Site[], syncedAt: string) {
  if (!("caches" in window)) return false;
  const items = rows.map((row) => {
    const {
      name,
      address,
      directions,
      hours,
      accessibility,
      kind,
      verifiedAt,
      dueAt,
      operationalStatus,
    } = row;
    if (
      !row.potableWaterConfirmed ||
      !row.freeWithoutPurchase ||
      !(
        kind === "business" ||
        (kind === "fountain" && row.fieldVerified === true)
      ) ||
      ![name, address, directions, verifiedAt, dueAt, operationalStatus].every(
        (x) => typeof x === "string",
      ) ||
      ![hours, accessibility].every(
        (x) => x === null || typeof x === "string",
      ) ||
      !Number.isFinite(Date.parse(verifiedAt)) ||
      !Number.isFinite(Date.parse(dueAt))
    )
      throw Error("Invalid public record");
    return {
      name,
      address,
      directions,
      hours,
      accessibility,
      kind,
      verifiedAt,
      dueAt,
      operationalStatus,
    };
  });
  const cache = await caches.open("fs-water-directory-v1");
  const key = "/offline-directory.json";
  const previous = await cache.match(key);
  if (previous && (await previous.json()).syncedAt > syncedAt) return true;
  // A successful empty result also replaces previously published locations.
  await cache.put(key, Response.json({ syncedAt, items }));
  return true;
}
