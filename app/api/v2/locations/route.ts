import { listSites } from "../../../../lib/directory";
import { classification } from "../../../../lib/water";

export const dynamic = "force-dynamic";

export async function GET() {
  const headers = { "Cache-Control": "no-store" };
  try {
    const sites = await listSites();
    const now = Date.now();
    return Response.json(
      sites.map((site) => ({
        ...site,
        classification: classification(site, now),
      })),
      {
        headers: {
          ...headers,
          "X-FSSP-Public-Sync": new Date(now).toISOString(),
        },
      },
    );
  } catch {
    return Response.json(
      { error: "Directory unavailable" },
      { status: 503, headers },
    );
  }
}
