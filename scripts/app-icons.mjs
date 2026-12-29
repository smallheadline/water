// Render the FSSP drop and wave mark at each native size, without remote assets.
import sharp from "sharp";
import { mkdir } from "node:fs/promises";

await mkdir("public/icons", { recursive: true });
for (const [style, size] of [
  ["water", 192],
  ["water", 512],
  ["maskable", 192],
  ["maskable", 512],
  ["apple", 180],
  ["apple", 167],
  ["apple", 152],
]) {
  const scale = style === "maskable" ? 0.86 : 1;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100">
 <defs><linearGradient id="blue" x2=".65" y2="1"><stop stop-color="#1488ed"/><stop offset="1" stop-color="#064bc3"/></linearGradient></defs>
 <rect width="100" height="100" rx="${style === "water" ? 21 : 0}" fill="url(#blue)"/>
 <g transform="translate(50 50) scale(${scale})">
 <path fill="white" d="M0 -37 C-6 -24 -29 -8 -29 8 A29 29 0 1 0 29 8 C29 -8 6 -24 0 -37Z"/>
 <path fill="none" stroke="#095fcc" stroke-width="4.6" stroke-linecap="round" d="M-16 7 Q-8 1 0 7 T16 7 M-16 17 Q-8 11 0 17 T16 17"/>
 </g></svg>`;
  await sharp(Buffer.from(svg))
    .png()
    .toFile(`public/icons/${style}-${size}.png`);
}
