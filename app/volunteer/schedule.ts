import { fieldSession } from "../../lib/session";
import { listSites } from "../../lib/directory";
import { opportunities } from "../../lib/water";
export async function schedule() {
  const session = await fieldSession();
  if (!session) return null;
  const { data, error } = await session.client.rpc("routine_days");
  if (error || !Number.isInteger(data) || data < 1 || data > 90) return null;
  const sites = await listSites().catch(() => null);
  return sites && opportunities(sites, Date.now(), data);
}
