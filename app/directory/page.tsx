import { listSites } from "../../lib/directory";
import { pageMetadata } from "../metadata";
import { PublicLanguage } from "../language";
import TextDirectory from "./text-directory";

export const dynamic = "force-dynamic";

export const metadata = pageMetadata("/directory", false);

export default async function Directory() {
  const sites = await listSites().catch(() => null);
  return (
    <PublicLanguage>
      <TextDirectory sites={sites} syncedAt={new Date().toISOString()} />
    </PublicLanguage>
  );
}
