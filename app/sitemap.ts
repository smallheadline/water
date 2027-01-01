import type { MetadataRoute } from "next";
import { origin, locationPath, languageUrls } from "../lib/urls";
import { listSites } from "../lib/directory";
export const dynamic = "force-dynamic";
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = origin;
  if (!base) return [];
  const sites = await listSites();
  return [
    "/",
    "/directory",
    "/about",
    ...sites.map((s) => locationPath(s.id)),
  ].flatMap((path) => {
    const languages = languageUrls(base, path);
    return [languages.en, languages.es].map((url) => ({
      url,
      alternates: { languages },
    }));
  });
}
