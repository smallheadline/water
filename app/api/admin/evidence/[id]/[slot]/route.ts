import { z } from "zod";
import { fieldSession } from "../../../../../../lib/session";
import { evidenceService } from "../../../../../../lib/evidence-server";
import { bucket, maxPhoto } from "../../../../../../lib/inspection";
export const dynamic = "force-dynamic";
const headers = {
  "Cache-Control": "private, no-store, max-age=0",
  "X-Content-Type-Options": "nosniff",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
  "Referrer-Policy": "no-referrer",
};
const unavailable = () => new Response(null, { status: 404, headers });
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string; slot: string }> },
) {
  const session = await fieldSession();
  if (session?.role !== "admin") return unavailable();
  const { id, slot } = await params;
  if (!z.uuid().safeParse(id).success || !/^[123]$/.test(slot))
    return unavailable();
  const { data: path, error } = await session.client.rpc("admin_photo", {
    p_id: id,
    p_slot: Number(slot),
  });
  if (
    error ||
    typeof path !== "string" ||
    !/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/.test(path)
  )
    return unavailable();
  const service = evidenceService();
  if (!service) return unavailable();
  const result = await service.storage.from(bucket).download(path);
  if (result.error || !result.data || result.data.size > maxPhoto)
    return unavailable();
  const bytes = new Uint8Array(await result.data.arrayBuffer());
  if (bytes[0] !== 255 || bytes[1] !== 216 || bytes[2] !== 255)
    return unavailable();
  return new Response(bytes, {
    headers: { ...headers, "Content-Type": "image/jpeg" },
  });
}
