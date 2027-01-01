import { createHash } from "node:crypto";
import { fieldRequest, fail } from "../../../../lib/field-request";
import {
  communityService,
  cleanupPictures,
} from "../../../../lib/community-server";
import { maxPortrait, sanitizePortrait } from "../../../../lib/portrait";
import { fieldSession } from "../../../../lib/session";
import { z } from "zod";

export async function POST(req: Request) {
  const ctx = await fieldRequest(req, maxPortrait);
  if (ctx instanceof Response) return ctx;
  const service = communityService();
  if (!service) return fail("Profile storage unavailable", 503);
  const { data: ticket, error } = await ctx.client.rpc("reserve_picture");
  if (error || !z.uuid().safeParse(ticket).success)
    return fail("Upload unavailable", error?.code === "PT429" ? 429 : 403);
  let bytes: Buffer;
  try {
    bytes = await sanitizePortrait(
      ctx.bytes,
      req.headers.get("content-type") || "",
    );
  } catch {
    return fail("Invalid image", 422);
  }
  try {
    const { error } = await service.storage
      .from("profile-images")
      .upload(ticket + ".webp", bytes, {
        contentType: "image/webp",
        cacheControl: "0",
        upsert: false,
      });
    if (error) return fail("Storage unavailable", 503);
    const saved = await service.rpc("commit_picture", {
      ticket,
      owner_id: ctx.id,
      bytes: bytes.length,
      content_hash: createHash("sha256").update(bytes).digest("hex"),
    });
    if (saved.error) return fail("Upload expired", 409);
    await cleanupPictures().catch(() => false);
    return Response.json({ saved: true });
  } catch {
    return fail("Upload failed", 503);
  }
}
export async function GET(req: Request) {
  const ticket = new URL(req.url).searchParams.get("id");
  const ctx = await fieldSession();
  if (!ctx || !z.uuid().safeParse(ticket).success)
    return new Response(null, { status: 404 });
  const allowed = async () =>
    (await ctx.client.rpc("picture_visible", { ticket })).data === true;
  const service = communityService();
  if (!service || !(await allowed()))
    return new Response(null, { status: 404 });
  const { data, error } = await service.storage
    .from("profile-images")
    .download(ticket + ".webp");
  if (!data || error || !(await allowed()))
    return new Response(null, { status: 404 });
  return new Response(data, {
    headers: {
      "Cache-Control": "private, no-store",
      "Content-Type": "image/webp",
      "X-Content-Type-Options": "nosniff",
      "Cross-Origin-Resource-Policy": "same-origin",
    },
  });
}
