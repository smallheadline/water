import { origin } from "../lib/urls";
export function JsonLd({ data }: { data: object }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: JSON.stringify({
          "@context": "https://schema.org",
          ...data,
        }).replace(/</g, "\\u003c"),
      }}
    />
  );
}

export const city = {
  "@type": "City",
  name: "Fort Smith",
  containedInPlace: {
    "@type": "State",
    name: "Arkansas",
    containedInPlace: { "@type": "Country", name: "United States" },
  },
};
export function Website() {
  if (!origin) return null;
  const publisher = origin + "/#operator";
  return (
    <JsonLd
      data={{
        "@graph": [
          {
            "@type": "WebSite",
            "@id": origin + "/#website",
            url: origin + "/",
            name: "ARWater",
            inLanguage: ["en", "es"],
            publisher: { "@id": publisher },
            about: city,
          },
          {
            "@type": "Organization",
            "@id": publisher,
            name: "Fort Smith Students for Progress",
            alternateName: "FSSP",
            areaServed: city,
          },
        ],
      }}
    />
  );
}
