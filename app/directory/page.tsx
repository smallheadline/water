import { listSites } from "../../lib/directory";
import { publicMetadata } from "../metadata";
import { PublicLanguage } from "../language";
import TextDirectory from "./text-directory";
export const dynamic = "force-dynamic";
export const metadata = publicMetadata(
  "/directory",
  "Text directory | Fort Smith Water Access",
  "Search verified water locations without loading a map.",
);
export default async function Directory() {
  const sites = await listSites().catch(() => null);
  return (
    <PublicLanguage>
      <TextDirectory sites={sites} syncedAt={new Date().toISOString()} />
    </PublicLanguage>
  );
}
