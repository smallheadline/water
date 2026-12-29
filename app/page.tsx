import Finder from "./finder";
import { PublicLanguage } from "./language";
import { publicMetadata } from "./metadata";
export const metadata = publicMetadata(
  "/",
  "ARWater | Fort Smith, Arkansas",
  "Free drinking water in Fort Smith, Arkansas. Check access, hours and verification dates.",
);
export default function Page() {
  return (
    <PublicLanguage>
      <Finder />
    </PublicLanguage>
  );
}
