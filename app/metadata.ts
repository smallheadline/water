import type { Metadata } from "next";
import { languageUrls, localized, origin } from "../lib/urls";

const pages = {
  "/": [
    [
      "Free drinking water in Fort Smith, Arkansas | ARWater",
      "Find public drinking fountains and free water bottle refills in Fort Smith, Arkansas. Check the latest inspection, opening hours and accessibility before you go.",
    ],
    [
      "Agua potable gratuita en Fort Smith, Arkansas | ARWater",
      "Busca fuentes de agua potable y lugares para rellenar tu botella gratis en Fort Smith, Arkansas. Consulta la última inspección, el horario y la accesibilidad.",
    ],
  ],
  "/directory": [
    [
      "Fort Smith drinking fountains and refill locations | ARWater",
      "Browse Fort Smith water locations without loading a map. Compare availability, street addresses, access instructions, hours and inspection dates.",
    ],
    [
      "Fuentes y puntos de recarga de agua en Fort Smith | ARWater",
      "Consulta la lista de lugares con agua en Fort Smith sin cargar un mapa. Compara la disponibilidad, las direcciones, el acceso, el horario y las fechas de inspección.",
    ],
  ],
  "/about": [
    [
      "How we verify water access in Fort Smith | ARWater",
      "Learn how Fort Smith Students for Progress checks drinking fountains and participating businesses, reviews reports and protects visitor privacy.",
    ],
    [
      "Cómo verificamos el acceso al agua en Fort Smith | ARWater",
      "Conoce cómo Fort Smith Students for Progress verifica fuentes y negocios participantes, revisa informes y protege tu privacidad.",
    ],
  ],
};
export function pageMetadata(path: keyof typeof pages, es: boolean) {
  const [title, description] = pages[path][es ? 1 : 0];
  return publicMetadata(path, title, description, es);
}

export function publicMetadata(
  path: string,
  title: string,
  description: string,
  es: boolean,
): Metadata {
  if (!origin)
    return { title, description, robots: { index: false, follow: true } };
  const url = origin + localized(path, es);
  const image = {
    url: origin + "/social.png",
    width: 1200,
    height: 630,
    alt: "ARWater · Fort Smith, Arkansas",
  };
  return {
    title,
    description,
    robots: { index: true, follow: true },
    alternates: { canonical: url, languages: languageUrls(origin, path) },
    openGraph: {
      type: "website",
      siteName: "ARWater",
      title,
      description,
      url,
      locale: es ? "es_US" : "en_US",
      alternateLocale: es ? "en_US" : "es_US",
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [image],
    },
  };
}
