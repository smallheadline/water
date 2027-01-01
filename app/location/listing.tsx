import { cache } from "react";
import { notFound } from "next/navigation";
import { z } from "zod";
import { listSites, publicClient } from "../../lib/directory";
import { locationPath, localized, origin } from "../../lib/urls";
import { listingCopy } from "../../lib/listing";
import { publicMetadata } from "../metadata";
import { PublicLanguage } from "../language";
import { PublicSite } from "../site-details";
import { JsonLd, city } from "../structured";

export type Props = { params: Promise<{ id: string }> };
const lookup = cache(async (id: string, es: boolean) => {
  if (!z.uuid().safeParse(id).success) return null;
  const [site] = await listSites(publicClient(), id.toLowerCase());
  if (!site) return null;
  return { site, path: locationPath(site.id), ...listingCopy(site, es) };
});
export async function metadataFor({ params }: Props, es: boolean) {
  const result = await lookup((await params).id, es);
  if (!result)
    return {
      title: es ? "Ficha no disponible" : "Listing unavailable",
      robots: { index: false },
    };
  return publicMetadata(result.path, result.title, result.description, es);
}
export async function Listing({ params, es }: Props & { es: boolean }) {
  const result = await lookup((await params).id, es);
  if (!result) notFound();
  const { site, description, path } = result;
  const place = {
    "@type": "Place",
    name: site.name,
    address: site.address,
    description,
    containedInPlace: city,
    geo: {
      "@type": "GeoCoordinates",
      latitude: site.coordinates[1],
      longitude: site.coordinates[0],
    },
    url: origin ? origin + localized(path, es) : undefined,
  };
  return (
    <PublicLanguage>
      <JsonLd data={place} />
      <PublicSite site={site} />
    </PublicLanguage>
  );
}
