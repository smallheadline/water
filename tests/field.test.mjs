import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { cleanPhoto } from "../lib/photo.ts";
import { maxSource } from "../lib/inspection.ts";
import { PGlite } from "@electric-sql/pglite";
import { install } from "./field-fixture.mjs";
test("photos lose EXIF and XMP, with size and actual content validation", async () => {
  const bytes = await sharp({
    create: { width: 24, height: 16, channels: 3, background: "blue" },
  })
    .withMetadata({ orientation: 6 })
    .withXmp("<x:xmpmeta>private</x:xmpmeta>")
    .jpeg()
    .toBuffer();
  assert.ok((await sharp(bytes).metadata()).exif);
  const result = await sharp(await cleanPhoto(bytes, "image/jpeg")).metadata();
  assert.equal(result.width, 16);
  for (const tag of ["exif", "xmp", "icc", "iptc", "orientation"])
    assert.equal(result[tag], undefined);
  await assert.rejects(cleanPhoto(bytes, "image/png"));
  await assert.rejects(cleanPhoto(Buffer.from("not an image"), "image/jpeg"));
  await assert.rejects(cleanPhoto(Buffer.alloc(maxSource + 1), "image/jpeg"));
});
test("field RLS and storage guards enforce own pending inspections only", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const a = crypto.randomUUID(),
    b = crypto.randomUUID(),
    sid = crypto.randomUUID();
  await install(db, a, b, sid);
  const rows = async (sql) => (await db.query(sql)).rows;
  const denied = (sql) => assert.rejects(db.exec(sql), { code: "42501" });
  const object = (
    owner = a,
    path = owner + "/" + crypto.randomUUID() + ".jpg",
  ) =>
    `insert into storage.objects values ('field-evidence','${path}','${owner}','{"size":123,"mimetype":"image/jpeg"}')`;
  assert.deepEqual(
    await rows(
      "select public,file_size_limit::int,allowed_mime_types from storage.buckets",
    ),
    [
      {
        public: false,
        file_size_limit: 5242880,
        allowed_mime_types: ["image/jpeg"],
      },
    ],
  );
  // Probe the exact installed policy expressions with IDs only. No water records.
  const [{ qual }] = await rows(
    "select qual from pg_policies where policyname='own_inspections'",
  );
  const [{ with_check }] = await rows(
    "select with_check from pg_policies where policyname='submit_inspections'",
  );
  const probe = () =>
    rows(`select (${qual}) as visible,(${with_check}) as writable from (values
 ('${a}'::uuid,'pending',null::uuid),('${b}','pending',null),('${a}','accepted',null),('${a}','pending','${b}')) r(submitted_by,status,location_id)`);
  const insert =
    "insert into public.submissions(kind,name) values ('business','')";
  await db.exec("set role anon");
  await denied(object());
  await denied(insert);
  await denied("select id from public.submissions");
  await db.exec("set role authenticated");
  await denied(object());
  await denied(insert);
  await db.exec(
    `reset role;insert into public.portal_roles(user_id,role) values ('${a}','volunteer'),('${b}','admin');set role authenticated`,
  );
  assert.deepEqual(await probe(), [
    { visible: true, writable: true },
    { visible: false, writable: false },
    { visible: true, writable: false },
    { visible: true, writable: false },
  ]);
  await denied("update public.submissions set status='accepted'");
  await denied("delete from public.submissions");
  await denied("insert into public.submissions(status) values ('accepted')");
  await denied(
    "insert into public.submissions(submitted_by) values ('" + b + "')",
  );
  await denied("insert into public.water_locations default values");
  await denied("select photo_paths from public.submissions");
  await denied(object(b));
  await denied(object(a, b + "/" + crypto.randomUUID() + ".jpg"));
  await denied(object(a, a + "/x.png"));
  await denied(object(a));
  const begin = async () =>
    (await rows("select public.begin_field_photo() id"))[0].id;
  const ticket = await begin();
  const path = a + "/" + ticket + ".jpg";
  const reserve = (id, owner = a, bytes = 123) =>
    db.exec(`select public.reserve_field_photo('${id}','${owner}',${bytes})`);
  const seal = (id, owner = a) =>
    db.exec(`select public.seal_field_photo('${id}','${owner}')`);
  await denied(object(a, path));
  await assert.rejects(reserve(ticket), { code: "42501" });
  await assert.rejects(seal(ticket), { code: "42501" });
  await denied("select * from public.field_photo_cleanup(true)");
  await denied("select * from water_admin.evidence");
  const spare = await begin(),
    tooBig = await begin(),
    abandoned = await begin(),
    wrongSize = await begin(),
    unused = await begin();
  await assert.rejects(begin(), { code: "PT429" });
  await db.exec(
    "reset role;update water_admin.evidence_budget set owner_bytes=500;set role service_role",
  );
  await assert.rejects(reserve(ticket, b), { code: "42501" });
  await reserve(ticket);
  await assert.rejects(reserve(ticket), { code: "42501" });
  await assert.rejects(seal(ticket), /Missing or incomplete/);
  await reserve(abandoned);
  await reserve(wrongSize, a, 124);
  await assert.rejects(reserve(tooBig, a, 131), { code: "PT429" });
  await db.exec(
    "reset role; update water_admin.evidence_budget set daily_files=3; set role service_role",
  );
  await assert.rejects(reserve(spare, a, 1), { code: "PT429" });
  await db.exec(
    "reset role; update water_admin.evidence_budget set daily_files=15,project_bytes=370; set role service_role",
  );
  await assert.rejects(reserve(unused, a, 1), { code: "PT429" });
  await db.exec("reset role");
  await db.exec(object(a, path));
  await db.exec(object(a, a + "/" + wrongSize + ".jpg"));
  await db.exec(object(a, a + "/" + abandoned + ".jpg"));
  await db.exec("set role service_role");
  await assert.rejects(seal(wrongSize), /Missing or incomplete/);
  await seal(ticket);
  await seal(abandoned);
  await db.exec("set role authenticated");
  assert.deepEqual(await rows("select * from storage.objects"), []);
  await db.exec(
    "delete from storage.objects;update storage.objects set name='altered';reset role",
  );
  assert.equal((await rows("select name from storage.objects"))[0].name, path);
  // Exercise the real attachment trigger on an ID-only harness, without site records.
  await db.exec(`create table bindings (id uuid default gen_random_uuid(),submitted_by uuid default auth.uid(),photo_paths text[]);
  create trigger bind before insert on bindings for each row execute function water_admin.check_evidence();
  grant insert(photo_paths) on bindings to authenticated; set role authenticated`);
  const bind = (...ids) =>
    db.exec(
      "insert into bindings(photo_paths) values (array[" +
        ids.map((id) => "'" + a + "/" + id + ".jpg'").join(",") +
        "])",
    );
  await assert.rejects(bind(ticket, ticket), /Invalid inspection/);
  await assert.rejects(bind(wrongSize), /Invalid inspection/);
  await bind(ticket);
  await db.exec(
    "reset role;update water_admin.evidence set reserved=now()-interval '49 hours' where reserved is not null;set role service_role",
  );
  const candidates = (claim) =>
    rows("select * from public.field_photo_cleanup(" + claim + ")");
  const preview = await candidates(false);
  assert.deepEqual(
    preview.map((r) => r.photo_id).sort(),
    [wrongSize, abandoned].sort(),
  );
  assert.equal((await candidates(true)).length, 2);
  const finish = async (id) =>
    (await rows("select public.finish_field_cleanup('" + id + "') ok"))[0].ok;
  assert.equal(await finish(abandoned), false);
  assert.equal(await finish(ticket), false);
  await db.exec("set role authenticated");
  await assert.rejects(bind(abandoned), /Invalid inspection/);
  // Simulate Storage API completion only on the local stub.
  await db.exec(
    `reset role;delete from storage.objects where name='${a}/${abandoned}.jpg';set role service_role`,
  );
  assert.equal(await finish(abandoned), true);
  assert.equal((await candidates(true)).length, 1);
  await db.exec("reset role");
  await db.exec(
    `update auth.sessions set user_id='${b}';set test.uid='${b}';set role authenticated`,
  );
  await denied(object(b));
  const adminTicket = await begin();
  assert.equal((await probe())[0].visible, false);
  assert.deepEqual(await rows("select * from storage.objects"), []);
  await assert.rejects(
    db.exec(
      `insert into public.submissions(photo_paths) values (array['${path}'])`,
    ),
    /Invalid inspection evidence/,
  );
  await assert.rejects(db.exec(insert), /field_visit_valid/);
  await db.exec(
    "reset role;update public.portal_roles set revoked_at=now();set role authenticated",
  );
  await denied(object(b));
  await denied(insert);
  await assert.rejects(begin(), { code: "42501" });
  assert.ok((await probe()).every((row) => !row.visible && !row.writable));
  await db.exec("set role service_role");
  await assert.rejects(reserve(adminTicket, b), { code: "42501" });
});
