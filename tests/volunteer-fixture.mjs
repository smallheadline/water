import { randomBytes, createHash } from "node:crypto";
export const intakeToken = randomBytes(32).toString("hex");
import { readFile } from "node:fs/promises";
export async function upgrade(db) {
  await db.exec(`alter table auth.users add column email text,add column deleted_at timestamptz,add column encrypted_password text;
alter table auth.sessions add column created_at timestamptz default now();`);
  await db.exec(
    await readFile("supabase/migrations/20261228000700_volunteers.sql", "utf8"),
  );
  await db.exec(
    `insert into water_admin.intake_config(token_digest) values(decode('${createHash("sha256").update(intakeToken).digest("hex")}','hex'))`,
  );
}
export const application = {
  preferred: "Fixture",
  email: "isolated@example.invalid",
  area: "Fort Smith",
  reason: "Isolated test",
  agree: true,
};
