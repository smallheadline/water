import "maplibre-gl/dist/maplibre-gl.css";
import "./globals.css";
import "./engagement.css";
import { NavigationFeedback } from "./feedback";
import type { Metadata, Viewport } from "next";
export const viewport: Viewport = {
  themeColor: "#075acb",
  viewportFit: "cover",
};
export const metadata: Metadata = {
  applicationName: "Fort Smith Water Access",
  appleWebApp: { capable: true, title: "FS Water", statusBarStyle: "default" },
  icons: {
    apple: [180, 167, 152].map((size) => ({
      url: `/icons/apple-${size}.png`,
      sizes: `${size}x${size}`,
      type: "image/png",
    })),
  },
  title: "Fort Smith Water Access | FSSP",
  description: "Find verified free drinking water in Fort Smith, Arkansas.",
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
