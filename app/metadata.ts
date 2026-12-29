import type { Metadata } from "next";
import { origin } from "../lib/urls";
export function publicMetadata(
  path: string,
  title: string,
  description: string,
): Metadata {
  const url = origin && origin + path;
  return {
    title,
    description,
    robots: { index: !!url, follow: true },
    ...(url
      ? {
          alternates: { canonical: url },
          openGraph: {
            type: "website",
            siteName: "Fort Smith Water Access",
            title,
            description,
            url,
            images: [
              {
                url: origin + "/icons/water-512.png",
                width: 512,
                height: 512,
                alt: "Fort Smith Water Access",
              },
            ],
          },
        }
      : {}),
  };
}
