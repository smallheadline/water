// Run manually only after the migration. No write probes or row logging.
import { publicClient, listSites } from "../lib/directory.ts";
try {
  const client = publicClient();
  await listSites(client);
  for (const [table, column] of [
    ["submissions", "id"],
    ["portal_roles", "role"],
    ["verification_logs", "id"],
    ["status_reports", "id"],
    ["water_locations", "verified_by"],
    ["water_locations", "photo_paths"],
    ["water_locations", "admin_actor"],
    ["water_locations", "admin_notes"],
    ["water_locations", "geographic_review"],
  ]) {
    const { error } = await client.from(table).select(column).limit(0);
    if (!error || error.code !== "42501") throw new Error();
  }
  console.log("Public directory read and private access checks passed.");
} catch {
  console.error(
    "Live checks failed. Verify the migration, API permissions and local configuration.",
  );
  process.exitCode = 1;
}
