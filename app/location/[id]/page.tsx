import { cache } from "react";
import { notFound } from "next/navigation";
import { z } from "zod";
import { listSites, publicClient } from "../../../lib/directory";
import { locationPath, origin } from "../../../lib/urls";
import { publicMetadata } from "../../metadata";
import { PublicLanguage } from "../../language";
import { PublicSite } from "../../site-details";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ id: string }> };
const lookup = cache(async (id: string) => {
  if (!z.uuid().safeParse(id).success) return null;
  return (await listSites(publicClient(), id.toLowerCase()))[0] ?? null;
});
export async function generateMetadata({ params }: Props) {
  const site = await lookup((await params).id);
  if (!site) return { title: "Listing unavailable", robots: { index: false } };
const sourceType =
  site.kind === "fountain"
    ? "Public Drinking Fountain"
    : "Free Water Refill Location";

return publicMetadata(
  locationPath(site.id),
  `${site.name} - ${sourceType} | Fort Smith, AR`,
  `Find ${site.name}, a ${sourceType.toLowerCase()} in Fort Smith, Arkansas. Check current availability, accessibility, hours and inspection information on ARWater.`,
);
}
export default async function LocationPage({ params }: Props) {
  const site = await lookup((await params).id);
  if (!site) notFound();
  const place = {
    "@context": "https://schema.org",
    "@type": "Place",
    name: site.name,
    address: site.address,
    geo: {
      "@type": "GeoCoordinates",
      latitude: site.coordinates[1],
      longitude: site.coordinates[0],
    },
    url: origin ? origin + locationPath(site.id) : undefined,
  };
  return (
    <PublicLanguage>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(place).replace(/</g, "\\u003c"),
        }}
      />
      <PublicSite site={site} />
    </PublicLanguage>
  );
}
