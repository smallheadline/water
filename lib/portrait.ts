import sharp from "sharp";
export const maxPortrait = 5 * 1024 * 1024;
export async function sanitizePortrait(bytes: Buffer, type: string) {
  if (bytes.length < 16 || bytes.length > maxPortrait)
    throw Error("Image size");
  const jpeg =
    bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255])) &&
    bytes.readUInt16BE(bytes.length - 2) === 0xffd9;
  const png =
    bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a" &&
    bytes.subarray(-12).toString("hex") === "0000000049454e44ae426082";
  const webp =
    bytes.toString("latin1", 0, 4) === "RIFF" &&
    bytes.toString("latin1", 8, 12) === "WEBP" &&
    bytes.readUInt32LE(4) === bytes.length - 8;
  if (!jpeg && !png && !webp) throw Error("Invalid raster");
  const image = sharp(bytes, { limitInputPixels: 20000000, failOn: "warning" });
  const meta = await image.metadata();
  if (
    !["jpeg", "png", "webp"].includes(meta.format) ||
    type !== "image/" + meta.format ||
    (meta.pages ?? 1) !== 1 ||
    Math.max(meta.width, meta.height) > 10000
  )
    throw Error("Invalid format");
  const result = await image
    .autoOrient()
    .resize(256, 256, { fit: "cover" })
    .flatten({ background: "white" })
    .webp({ quality: 80 })
    .toBuffer();
  if (result.length >= 102400) throw Error("Image too large");
  return result;
}
