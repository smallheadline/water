import { readFile, readdir } from "node:fs/promises";
const files = await readdir(".next/static", { recursive: true });
if (!files.some((p) => p.endsWith(".js"))) throw Error("Build first");
const names = [
  "SUPABASE_COMMUNITY_SECRET_KEY",
  "SUPABASE_INVITATION_SECRET_KEY",
  "SUPABASE_EVIDENCE_SECRET_KEY",
  "ARWATER_INTAKE_TOKEN",
];
const forbidden = [
  ...names,
  ...names.map((n) => process.env[n]).filter(Boolean),
  "sb_secret_",
];
for (const path of files.filter((p) => /\.(js|map|css)$/.test(p))) {
  const body = await readFile(".next/static/" + path, "utf8");
  if (forbidden.some((value) => body.includes(value)))
    throw Error("Server credential marker detected in " + path);
}
console.log(
  "No privileged key markers or supplied test canaries in browser bundles.",
);
