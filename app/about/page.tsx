import { publicMetadata } from "../metadata";
import { PublicLanguage, PublicHeader } from "../language";
import { Trust } from "../trust";
export const metadata = publicMetadata(
  "/about",
  "About | Fort Smith Water Access",
  "How FSSP verifies water sources, handles reports and protects privacy.",
);
export default function About() {
  return (
    <PublicLanguage>
      <PublicHeader />
      <div className="reading" role="main">
        <Trust />
      </div>
    </PublicLanguage>
  );
}
