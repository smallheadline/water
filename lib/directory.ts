import { needsReinspection, type Site } from "./water.ts";
import { createClient } from "@supabase/supabase-js";

export function publicClient() {
  return serverClient();
}
export function serverClient(token?: string) {
  const {
    NEXT_PUBLIC_SUPABASE_URL: url,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key,
  } = process.env;
  if (!url || !key?.startsWith("sb_publishable_"))
    throw new Error("Missing public Supabase configuration");
  return createClient(url, key, {
    ...(token ? { accessToken: async () => token } : {}),
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      fetch: (input, init) =>
        fetch(input, { ...init, cache: "no-store", redirect: "error" }),
    },
  });
}

export async function listSites(
  client = publicClient(),
  id?: string,
): Promise<Site[]> {
  const sites: Site[] = [];
  const signal = AbortSignal.timeout(12000);
  // Use a stable cursor even when the project's API row limit is small.
  let cursor: string | undefined;
  while (true) {
    const query = client
      .rpc("water_infrastructure_v2", {}, { get: true })
      .select(
        "id,kind,name,address,access_instructions,operating_hours,accessibility,latitude,longitude,gps_accuracy_m,field_verified,free_without_purchase,verified_at,operational_status,potable_water_confirmed,nonpotable,seasonal_confirmed,reinspection_interval_days,overdue,classification",
      )
      .order("id")
      .limit(500);
    if (cursor) query.gt("id", cursor);
    if (id) query.eq("id", id);
    const { data, error } = await query.abortSignal(signal);
    if (error || !Array.isArray(data)) throw new Error("Directory unavailable");
    if (!data.length) return sites;
    for (const row of data) {
      if (
        typeof row.nonpotable !== "boolean" ||
        typeof row.overdue !== "boolean" ||
        typeof row.seasonal_confirmed !== "boolean" ||
        typeof row.potable_water_confirmed !== "boolean" ||
        !["available", "seasonal", "broken", "unconfirmed"].includes(
          row.classification,
        )
      )
        throw new Error("Missing directory safety information");
      const info = {
        classification: row.classification,
        operationalStatus: row.operational_status,
        needsReinspection:
          row.overdue ||
          needsReinspection(row.verified_at, row.reinspection_interval_days),
        potableWaterConfirmed: row.potable_water_confirmed,
        nonpotable: row.nonpotable === true,
        seasonalConfirmed: row.seasonal_confirmed === true,
        freeWithoutPurchase: true as const,
        id: row.id,
        name: row.name,
        address: row.address,
        directions: row.access_instructions,
        hours: row.operating_hours,
        accessibility: row.accessibility,
        verifiedAt: row.verified_at,
        dueAt: new Date(
          Date.parse(row.verified_at) +
            row.reinspection_interval_days * 86400000,
        ).toISOString(),
        accuracyMeters: row.gps_accuracy_m,
        coordinates: [row.longitude, row.latitude] as [number, number],
      };
      if (
        (row.kind === "business" &&
          (row.potable_water_confirmed !== true || row.nonpotable)) ||
        row.free_without_purchase !== true ||
        !row.verified_at ||
        !Number.isFinite(row.longitude) ||
        !Number.isFinite(row.latitude)
      )
        continue;
      if (row.kind === "fountain" && row.field_verified === true)
        sites.push({ ...info, kind: "fountain", fieldVerified: true });
      if (row.kind === "business") sites.push({ ...info, kind: "business" });
    }
    if (id) return sites.filter((site) => site.id === id);
    cursor = data[data.length - 1].id;
  }
}
