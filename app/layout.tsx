import "maplibre-gl/dist/maplibre-gl.css";
import "./globals.css";
import "./engagement.css";
import { NavigationFeedback } from "./feedback";
import type { Metadata, Viewport } from "next";
export const viewport: Viewport = {
  themeColor: "#004d96",
  viewportFit: "cover",
};
export const metadata: Metadata = {
  verification: {
    google: "QsKjmhf1xWhV931r-5jRXm4Pk9yeke8VjgNS8uhEF6I",
  },
  applicationName: "ARWater",
  appleWebApp: { capable: true, title: "ARWater", statusBarStyle: "default" },
  icons: {
    apple: [180, 167, 152].map((size) => ({
      url: `/icons/apple-${size}.png`,
      sizes: `${size}x${size}`,
      type: "image/png",
    })),
  },
  title: "Free Drinking Water in Fort Smith, Arkansas | ARWater",
description: "Find public drinking fountains and free water refill locations in Fort Smith, Arkansas. Explore verified locations, availability, hours and accessibility.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <NavigationFeedback />
        {children}
      </body>
    </html>
  );
}
