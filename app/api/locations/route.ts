import { listSites } from "../../../lib/directory";
import { classification } from "../../../lib/water";
export const dynamic = "force-dynamic";
export async function GET() {
  const headers = { "Cache-Control": "no-store" };
  try {
    // Installed Phase 8B clients use every returned row for distance searches.
    const sites = (await listSites()).filter(
      (site) => classification(site) === "available",
    );
    return Response.json(sites, {
      headers: { ...headers, "X-FSSP-Public-Sync": new Date().toISOString() },
    });
  } catch {
    return Response.json(
      { error: "Directory unavailable" },
      { status: 503, headers },
    );
  }
}
