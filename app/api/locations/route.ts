import { listSites } from "../../../lib/directory";
export const dynamic = "force-dynamic";
export async function GET() {
  const headers = { "Cache-Control": "no-store" };
  try {
    const sites = await listSites();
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
