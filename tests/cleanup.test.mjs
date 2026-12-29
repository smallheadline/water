import test from "node:test";
import assert from "node:assert/strict";
import { cleanup } from "../scripts/cleanup-runner.mjs";
test("cleanup previews without deletion, rejects arbitrary paths and retries failed claims", async () => {
  const photo_id = crypto.randomUUID();
  const candidate = {
    photo_id,
    object_path: crypto.randomUUID() + "/" + photo_id + ".jpg",
    stored_bytes: 100,
  };
  const calls = [];
  let fail = true;
  const service = {
    rpc: async (name, args) => {
      calls.push([name, args]);
      return { data: name === "field_photo_cleanup" ? [candidate] : true };
    },
    storage: {
      from: (bucket) => ({
        remove: async (paths) => {
          calls.push([bucket, paths]);
          return { error: fail };
        },
      }),
    },
  };
  await cleanup(service);
  assert.deepEqual(calls, [["field_photo_cleanup", { p_claim: false }]]);
  assert.equal((await cleanup(service, true)).failed, 1);
  assert.equal(calls.length, 3);
  fail = false;
  assert.equal((await cleanup(service, true)).completed, 1);
  assert.deepEqual(calls.slice(-2), [
    ["field-evidence", [candidate.object_path]],
    ["finish_field_cleanup", { p_id: photo_id }],
  ]);
  candidate.object_path = "../untrusted";
  await assert.rejects(cleanup(service, true));
  assert.equal(calls.at(-1)[0], "field_photo_cleanup");
});
