
import { listSites } from "../../lib/directory";
import { publicMetadata } from "../metadata";
import { PublicLanguage } from "../language";
import TextDirectory from "./text-directory";

export const dynamic = "force-dynamic";

export const metadata = publicMetadata(
  "/directory",
  "Public Drinking Fountain Directory - Fort Smith, AR | ARWater",
  "Browse public drinking fountains and free water refill locations in Fort Smith, Arkansas. Check availability, hours, accessibility and inspection information without loading a map.",
);

export default async function Directory() {
  const sites = await listSites().catch(() => null);
  return (
    <PublicLanguage>
      <TextDirectory sites={sites} syncedAt={new Date().toISOString()} />
    </PublicLanguage>
  );
}
