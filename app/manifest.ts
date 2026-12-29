import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    start_url: "/",
    scope: "/",
    name: "ARWater",
    short_name: "ARWater",
    lang: "en",
    description: "Free drinking water in Fort Smith, Arkansas. Check access, hours and verification dates.",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#004d96",
    icons: [
      {
        src: "/icons/water-192.png",
        type: "image/png",
        sizes: "192x192",
        purpose: "any",
      },
      {
        src: "/icons/water-512.png",
        type: "image/png",
        sizes: "512x512",
        purpose: "any",
      },
      {
        src: "/icons/maskable-192.png",
        type: "image/png",
        sizes: "192x192",
        purpose: "maskable",
      },
      {
        src: "/icons/maskable-512.png",
        type: "image/png",
        sizes: "512x512",
        purpose: "maskable",
      },
    ],
  };
}
