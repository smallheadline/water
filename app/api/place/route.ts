import { geocoder } from "../../../lib/geocode";
const search = geocoder();
export async function POST(request: Request) {
  try {
    const size = Number(request.headers.get("content-length"));
    if (
      !size ||
      size > 1024 ||
      request.headers.get("x-water-search") !== "place"
    )
      return new Response(null, { status: 400 });
    const endpoint = process.env.PHOTON_URL ?? "https://photon.komoot.io/api/";
    const result = await search(await request.text(), endpoint);
    return Response.json(result.places ?? [], {
      status: result.status,
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return new Response(null, { status: 503 });
  }
}
