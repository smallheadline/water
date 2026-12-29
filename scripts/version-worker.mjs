// Derive the atomic shell generation from the exact inputs used at build time.
import { createHash } from "node:crypto";
import { readFile, writeFile, readdir } from "node:fs/promises";
const path = "public/sw.js";
const previous = await readFile(path, "utf8");
const template = previous.replace(
  /const shell = "fs-water-shell-[\w-]+";/,
  'const shell = "fs-water-shell-BUILD";',
);
if (!template.includes("fs-water-shell-BUILD"))
  throw Error("Missing shell generation");
const hash = createHash("sha256").update(template);
for (const file of [
  "app/manifest.ts",
  "public/offline.html",
  "public/offline.js",
  "public/offline.css",
  ...(await readdir("public/icons"))
    .sort()
    .map((name) => "public/icons/" + name),
]) {
  hash.update(file).update(await readFile(file));
}
const next = template.replace(
  "fs-water-shell-BUILD",
  "fs-water-shell-" + hash.digest("hex").slice(0, 16),
);
if (previous !== next) await writeFile(path, next);
