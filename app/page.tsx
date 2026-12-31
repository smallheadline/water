import Finder from "./finder";
import { PublicLanguage } from "./language";
import { publicMetadata } from "./metadata";
export const metadata = publicMetadata(
  "/",
  "Free Drinking Water in Fort Smith, Arkansas | ARWater",
  "Find public drinking fountains and free water refill locations in Fort Smith, Arkansas. Explore verified locations, availability, hours and accessibility.",
);
export default function Page() {
  return (
    <PublicLanguage>
      <Finder />
    </PublicLanguage>
  );
}
