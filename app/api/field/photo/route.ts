import { fieldRequest, fail } from "../../../../lib/field-request";
import { bucket, maxSource } from "../../../../lib/inspection";
import { cleanPhoto } from "../../../../lib/photo";
import { evidenceService } from "../../../../lib/evidence-server";
import { createHash } from "node:crypto";

function rejected(code?: string) {
  if (code === "PT429")
    return fail(
      "Photo limit reached. Wait before retrying or contact FSSP about storage capacity.",
      429,
    );
  if (code === "42501")
    return fail("Access expired or changed. Sign in again.", 403);
  return fail("Photo upload failed. Check access and retry.", 503);
}

export async function POST(request: Request) {
  const ctx = await fieldRequest(request, maxSource);
  if (ctx instanceof Response) return ctx;
  const service = evidenceService();
  if (!service)
    return fail("Private photo storage is not configured. Contact FSSP.", 503);
  const attempt = await ctx.client.rpc("begin_field_photo");
  if (attempt.error || !attempt.data) return rejected(attempt.error?.code);
  const id = attempt.data;
  let jpeg;
  try {
    jpeg = await cleanPhoto(
      ctx.bytes,
      request.headers.get("content-type") ?? "",
    );
  } catch {
    return fail(
      "Choose a valid single JPEG, PNG or WebP image up to 12 MB and 52 megapixels.",
      422,
    );
  }
  const args = { p_id: id, p_actor: ctx.id };
  const reservation = await service.rpc("reserve_field_photo", {
    ...args,
    p_bytes: jpeg.length,
  });
  if (reservation.error || reservation.data !== ctx.id + "/" + id + ".jpg")
    return rejected(reservation.error?.code);
  const { error } = await service.storage
    .from(bucket)
    .upload(reservation.data, jpeg, {
      contentType: "image/jpeg",
      upsert: false,
      cacheControl: "0",
    });
  if (error) return rejected();
  const seal = await service.rpc("seal_inspection_photo", {
    ...args,
    p_digest: createHash("sha256").update(jpeg).digest("hex"),
  });
  if (seal.error || seal.data !== true) return rejected(seal.error?.code);
  return Response.json({ id });
}
