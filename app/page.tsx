import Finder from "./finder";
import { PublicLanguage } from "./language";
import { publicMetadata } from "./metadata";
export const metadata = publicMetadata(
  "/",
  "Fort Smith Water Access | FSSP",
  "Find verified free drinking water in Fort Smith, Arkansas.",
);
export default function Page() {
  return (
    <PublicLanguage>
      <Finder />
    </PublicLanguage>
  );
}
