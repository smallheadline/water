import { pageMetadata } from "../metadata";
import { PublicLanguage, PublicHeader } from "../language";
import { Trust } from "../trust";
export const metadata = pageMetadata("/about", false);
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
