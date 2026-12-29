import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
test("migration enforces explicit grants and RLS without seed records", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(
    "create role anon; create role authenticated; alter default privileges grant all on tables to anon,authenticated;",
  );
  await db.exec(
    await readFile(
      "supabase/migrations/20261228000100_water_access.sql",
      "utf8",
    ),
  );
  // Exercise the installed policy over flags alone, without creating locations.
  const {
    rows: [{ qual }],
  } = await db.query(
    "select qual from pg_policies where policyname='approved_public_sites'",
  );
  const cases =
    await db.query(`select kind,status,is_public,field_verified,free_without_purchase,potable_water_confirmed,(${qual}) as allowed
    from unnest(array['fountain','business']) k(kind)
    cross join unnest(array['approved','pending','suspended','rejected']) s(status)
    cross join unnest(array[true,false]) p(is_public)
    cross join unnest(array[true,false]) f(field_verified)
    cross join unnest(array[true,false]) b(free_without_purchase)
    cross join unnest(array[true,false]) c(potable_water_confirmed)
    cross join (select now() as verified_at) v`);
  for (const row of cases.rows)
    assert.equal(
      row.allowed,
      row.is_public &&
        row.status === "approved" &&
        row.free_without_purchase &&
        row.potable_water_confirmed &&
        (row.kind === "business" || row.field_verified),
    );
  // Evaluate the installed approval constraint without inserting location data.
  const {
    rows: [{ rule }],
  } = await db.query(
    "select pg_get_expr(conbin,conrelid) as rule from pg_constraint where conname='verified_before_approval'",
  );
  const approvals =
    await db.query(`select kind,field_verified,free_without_purchase,potable_water_confirmed,
    photo_paths,gps_accuracy_m,position_confirmed_at,(${rule}) as approved
    from unnest(array['fountain','business']) k(kind)
    cross join unnest(array[true,false]) f(field_verified)
    cross join unnest(array[true,false]) b(free_without_purchase)
    cross join unnest(array[true,false]) c(potable_water_confirmed)
    cross join (values ('{}'::text[]),(array[null,'  ']),(array['evidence'])) ph(photo_paths)
    cross join unnest(array[5,6]) g(gps_accuracy_m)
    cross join unnest(array[now(),null]) m(position_confirmed_at)
    cross join (select 'approved' as status, now() as verified_at, 'reviewer' as verified_by,
      'instructions' as access_instructions) v`);
  for (const r of approvals.rows) {
    const precise = r.gps_accuracy_m <= 5 || r.position_confirmed_at !== null;
    assert.equal(
      r.approved,
      r.free_without_purchase &&
        r.potable_water_confirmed &&
        (r.kind === "business" ||
          (r.field_verified && precise && r.photo_paths.includes("evidence"))),
    );
  }
  await assert.rejects(
    db.exec(
      "insert into water_admin.fort_smith_screen(south,north,west,east,source) values(1,0,0,1,'invalid')",
    ),
    { code: "23514" },
  );
  const tables = [
    "water_locations",
    "submissions",
    "verification_logs",
    "status_reports",
  ];
  for (const table of tables) {
    assert.equal(
      (
        await db.query("select relrowsecurity from pg_class where relname=$1", [
          table,
        ])
      ).rows[0].relrowsecurity,
      true,
    );
    assert.deepEqual(
      (await db.query("select * from public." + table)).rows,
      [],
    );
  }
  for (const role of ["anon", "authenticated"]) {
    await db.exec("set role " + role);
    await assert.rejects(db.exec("select * from water_admin.location_review"), {
      code: "42501",
    });
    for (const table of tables) {
      for (const action of [
        "delete from",
        "update",
        "insert into",
        "truncate",
      ]) {
        const suffix =
          action === "update"
            ? " set id=default"
            : action === "insert into"
              ? " default values"
              : "";
        await assert.rejects(db.exec(action + " public." + table + suffix), {
          code: "42501",
        });
      }
      await assert.rejects(db.exec("select * from public." + table), {
        code: "42501",
      });
      if (role !== "anon" || table !== "water_locations")
        await assert.rejects(db.exec("select id from public." + table), {
          code: "42501",
        });
    }
    if (role === "anon") {
      assert.deepEqual(
        (
          await db.query(
            "select id,kind,name,address,access_instructions,operating_hours,accessibility,latitude,longitude,gps_accuracy_m,field_verified,free_without_purchase,verified_at,operational_status,potable_water_confirmed,reinspection_interval_days from public.water_locations",
          )
        ).rows,
        [],
      );
      const plan = JSON.stringify(
        (await db.query("explain select id from public.water_locations")).rows,
      );
      for (const term of [
        "approved",
        "is_public",
        "verified_at",
        "field_verified",
        "free_without_purchase",
      ])
        assert.ok(plan.includes(term));
      for (const column of [
        "verified_by",
        "photo_paths",
        "position_confirmed_by",
        "position_confirmation_method",
      ])
        await assert.rejects(
          db.exec("select " + column + " from public.water_locations"),
          { code: "42501" },
        );
    }
    await db.exec("reset role");
  }
});
