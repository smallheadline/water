import { verificationKey } from "../../lib/indexnow";
import { origin } from "../../lib/urls";
export const dynamic = "force-dynamic";
export function GET() {
  const key =
    origin === "https://arwater.org" &&
    verificationKey(process.env.INDEXNOW_KEY);
  return new Response(key || null, {
    status: key ? 200 : 404,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "X-Robots-Tag": "noindex",
      "Cache-Control": "no-store",
    },
  });
}
