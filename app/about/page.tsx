import { publicMetadata } from "../metadata";
import { PublicLanguage, PublicHeader } from "../language";
import { Trust } from "../trust";
export const metadata = publicMetadata(
  "/about",
  "About ARWater | Free Public Water Access in Arkansas",
  "Learn how ARWater, a free public-service project by Fort Smith Students for Progress, documents drinking fountains, verifies water access and protects user privacy.",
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
