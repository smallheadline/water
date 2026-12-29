import sharp from "sharp";
import { maxPhoto, maxSource } from "./inspection.ts";

export async function cleanPhoto(bytes: Buffer, type: string) {
  if (!bytes.length || bytes.length > maxSource) throw Error("Invalid size");
  // Reject vector/document formats before handing untrusted input to a decoder.
  const signature = bytes.subarray(0, 12);
  if (!(
    signature.subarray(0, 3).equals(Buffer.from([255, 216, 255])) ||
    signature.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")) ||
    (signature.toString("ascii", 0, 4) === "RIFF" &&
      signature.toString("ascii", 8, 12) === "WEBP")
  ))
    throw Error("Unsupported format");
  const pipeline = sharp(bytes, {
    limitInputPixels: 52_000_000,
    failOn: "warning",
  });
  const meta = await pipeline.metadata();
  if (
    !["jpeg", "png", "webp"].includes(meta.format) ||
    "image/" + meta.format !== type ||
    (meta.pages ?? 1) > 1
  )
    throw Error("Invalid image");
  // Rotate first. Sharp's default output drops EXIF, GPS, XMP, IPTC and the input profile.
  const result = await pipeline
    .autoOrient()
    .resize({
      width: 2400,
      height: 2400,
      fit: "inside",
      withoutEnlargement: true,
    })
    .flatten({ background: "white" })
    .jpeg({ quality: 84 })
    .toBuffer();
  if (result.length > maxPhoto) throw Error("Photo too large");
  return result;
}
