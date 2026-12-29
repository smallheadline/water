import { publicClient } from "../../../lib/directory";
export const dynamic = "force-dynamic";
export async function GET() {
  const { data, error } = await publicClient().rpc("water_impact");
  return Response.json(data, {
    status: error ? 503 : 200,
    headers: { "Cache-Control": "no-store" },
  });
}
