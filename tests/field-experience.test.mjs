import test from "node:test";
import assert from "node:assert/strict";
import { inspection } from "../lib/inspection.ts";
import { findingStatus, observationLabel } from "../lib/water.ts";

test("field findings require an observation independent of drinking water safety", () => {
  const sample = {
    id: crypto.randomUUID(),
    kind: "fountain",
    name: "Isolated fixture",
    address: "Test only",
    latitude: 0,
    longitude: 0,
    measured_latitude: 0,
    measured_longitude: 0,
    measured_accuracy_m: 7,
    measured_at: new Date().toISOString(),
    access_instructions: "Fixture",
    operating_hours: "Unknown",
    accessibility: "Unknown",
    operational_status: "seasonal_unavailable",
    seasonal_basis: "suspected",
    potable_water_confirmed: false,
    free_without_purchase: true,
    business_participation_confirmed: false,
    inspection_notes: "No flow in cold weather, no visible damage",
    photos: [crypto.randomUUID()],
  };
  const valid = (fields) =>
    inspection.safeParse({ ...sample, ...fields }).success;
  assert.ok(valid({}));
  assert.ok(
    valid({
      seasonal_basis: "confirmed",
      inspection_notes: "Fixture closure notice",
    }),
  );
  assert.equal(valid({ seasonal_basis: undefined }), false);
  assert.equal(valid({ inspection_notes: " " }), false);
  assert.equal(valid({ potable_water_confirmed: undefined }), false);
  assert.equal(valid({ operational_status: "working" }), false);
  assert.equal(
    valid({ kind: "business", business_participation_confirmed: true }),
    false,
  );
  assert.equal(valid({ volunteer_feedback: "self review" }), false);
  const broken = { operational_status: "broken", seasonal_basis: undefined };
  assert.ok(
    valid({ ...broken, inspection_notes: "Broken control in cold weather" }),
  );
  assert.equal(valid({ ...broken, inspection_notes: "" }), false);
  assert.match(
    observationLabel(sample.operational_status, "suspected"),
    /Suspected/,
  );
});

test("preview and recommendations distinguish malfunction, inference and confirmation", () => {
  for (const potable of [true, false]) {
    assert.equal(
      findingStatus("seasonal_unavailable", potable, false, false),
      "unconfirmed",
    );
    assert.equal(
      findingStatus("seasonal_unavailable", potable, true, false),
      "seasonal",
    );
    assert.equal(findingStatus("broken", potable, false, false), "broken");
    assert.equal(
      findingStatus("unknown", potable, false, false),
      "unconfirmed",
    );
  }
  assert.equal(findingStatus("working", false, false, false), "unconfirmed");
  assert.equal(findingStatus("working", true, false, true), "unconfirmed");
  assert.equal(findingStatus("working", true, false, false), "available");
});
