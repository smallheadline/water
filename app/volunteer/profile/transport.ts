// Stay below the hosting request limit. Check the original dimensions before
// decoding large local images. The server always validates and re-encodes the upload.
function dimensions(bytes: Uint8Array, type: string) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (p: number) => String.fromCharCode(...bytes.subarray(p, p + 4));
  if (
    type === "image/png" &&
    view.getUint32(0) === 0x89504e47 &&
    tag(12) === "IHDR" &&
    tag(bytes.length - 8) === "IEND"
  ) {
    for (let i = 8; i + 12 <= bytes.length; i += 12 + view.getUint32(i))
      if (tag(i + 4) === "acTL") throw Error();
    return [view.getUint32(16), view.getUint32(20)];
  }
  if (
    type === "image/jpeg" &&
    view.getUint16(0) === 0xffd8 &&
    view.getUint16(bytes.length - 2) === 0xffd9
  ) {
    let p = 2;
    while (p < bytes.length && bytes[p] === 255) {
      const code = bytes[p + 1],
        length = view.getUint16(p + 2);
      if (length < 2 || code === 218) break;
      if ([192, 193, 194].includes(code))
        return [view.getUint16(p + 7), view.getUint16(p + 5)];
      p += 2 + length;
    }
  }
  if (
    type === "image/webp" &&
    tag(0) === "RIFF" &&
    tag(8) === "WEBP" &&
    view.getUint32(4, true) + 8 === bytes.length
  ) {
    if (tag(12) === "VP8X" && !(bytes[20] & 2))
      return [
        1 + (view.getUint32(24, true) & 0xffffff),
        1 + (view.getUint32(26, true) >>> 8),
      ];
    if (tag(12) === "VP8 ")
      return [
        view.getUint16(26, true) & 16383,
        view.getUint16(28, true) & 16383,
      ];
    if (tag(12) === "VP8L") {
      const h = view.getUint32(21, true);
      return [1 + (h & 16383), 1 + ((h >>> 14) & 16383)];
    }
  }
  throw Error();
}
export async function portraitBody(file: File) {
  if (file.size <= 4 * 1024 * 1024) return file;
  if (file.size > 5 * 1024 * 1024) throw Error();
  const [w, h] = dimensions(
    new Uint8Array(await file.arrayBuffer()),
    file.type,
  );
  if (!w || !h || w * h > 20000000 || Math.max(w, h) > 10000) throw Error();
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 512;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error();
    const side = Math.min(bitmap.width, bitmap.height);
    ctx.drawImage(
      bitmap,
      (bitmap.width - side) / 2,
      (bitmap.height - side) / 2,
      side,
      side,
      0,
      0,
      512,
      512,
    );
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(Error())),
        "image/png",
      ),
    );
  } finally {
    bitmap.close();
  }
}
