// Low-volume single-process deployment. No request headers, cookies or GPS forwarded.
type Place = { label: string; point: [number, number] };
export function geocoder() {
  const cache = new Map<string, { expires: number; result: Place[] }>();
  let recent: number[] = [];
  return async (text: string, endpoint: string, request = fetch) => {
    const query = text.trim().replace(/\s+/g, " ").toLowerCase();
    if (
      query.length < 3 ||
      query.length > 100 ||
      !/[a-z]/i.test(query) ||
      /@|https?:|\d+\.\d{3}/.test(query)
    )
      return { status: 400 };
    const now = Date.now();
    for (const [key, item] of cache) if (item.expires <= now) cache.delete(key);
    const key = endpoint + "|" + query;
    const hit = cache.get(key);
    if (hit) return { status: 200, places: hit.result };
    recent = recent.filter((t) => t > now - 3600000);
    if (recent.length >= 10 || now - (recent.at(-1) ?? 0) < 5000)
      return { status: 429 };
    recent.push(now);
    const url = new URL(endpoint);
    if (url.protocol !== "https:") return { status: 503 };
    url.search = new URLSearchParams({
      q: query + ", Fort Smith, Arkansas",
      bbox: "-94.55,35.20,-94.20,35.52",
      limit: "4",
      lang: "en",
    }).toString();
    const response = await request(url, {
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(6500),
      headers: {
        "User-Agent":
          "FortSmithWaterAccess/1.0 (Fort Smith Students for Progress)",
      },
    });
    if (!response.ok) return { status: 503 };
    const result: Place[] = [];
    for (const f of (await response.json()).features.slice(0, 4)) {
      const [lng, lat] = f.geometry.coordinates;
      const p = f.properties;
      const label = [p.name, p.housenumber, p.street, p.city, p.postcode]
        .filter(Boolean)
        .join(" ");
      if (
        label &&
        Number.isFinite(lng) &&
        Number.isFinite(lat) &&
        lng >= -94.55 &&
        lng <= -94.2 &&
        lat >= 35.2 &&
        lat <= 35.52
      )
        result.push({ label, point: [lng, lat] });
    }
    cache.set(key, { result, expires: now + 86400000 });
    return { status: 200, places: result };
  };
}
