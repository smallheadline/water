import type { MetadataRoute } from "next";
import { origin, locationPath } from "../lib/urls";
import { listSites } from "../lib/directory";
export const dynamic = "force-dynamic";
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (!origin) return [];
  const sites = await listSites();
  return [
    "/",
    "/directory",
    "/about",
    ...sites.map((s) => locationPath(s.id)),
  ].map((path) => ({ url: origin + path }));
}
