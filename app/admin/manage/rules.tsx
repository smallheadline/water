import { administrator } from "../access";
import { cleanupPictures } from "../../../lib/community-server";
import { Submit } from "../../feedback";
import { redirect } from "next/navigation";
async function change(form: FormData) {
  "use server";
  const { client } = await administrator();
  const decision = String(form.get("decision"));
  const confirmed = form.has("confirm");
  const saved =
    confirmed &&
    (decision === "cleanup"
      ? await cleanupPictures().catch(() => false)
      : decision === "capacity"
        ? !(
            await client.rpc("picture_capacity", {
              slots: Number(form.get("slots")),
              reason: String(form.get("reason")),
              confirmed,
            })
          ).error
        : !(
            await client.rpc("word_policy", {
              entry: String(form.get("entry")),
              decision,
              reason: String(form.get("reason")),
              confirmed,
            })
          ).error);
  redirect("/admin/manage?tab=users&status=" + (saved ? "saved" : "failed"));
}
export default async function Rules() {
  const { client } = await administrator();
  const [{ data }, { data: usage }] = await Promise.all([
    client.rpc("username_rules"),
    client.rpc("picture_usage"),
  ]);
  return (
    <>
      <details>
        <summary>Username rules · contains offensive terms</summary>
        <ul>
          {data?.map((r: { word: string; allow_exact: boolean }) => (
            <li key={r.word + String(r.allow_exact)}>
              {r.word} · {r.allow_exact ? "exact exception" : "blocked"}
            </li>
          ))}
        </ul>
        <form action={change}>
          <fieldset>
            <label>
              Word or exact username
              <input name="entry" required maxLength={20} />
            </label>
            <label>
              Rule
              <select name="decision" defaultValue="" required>
                <option value="" disabled>
                  Choose
                </option>
                <option value="block">Block normalized word</option>
                <option value="allow">Allow exact username</option>
                <option value="remove">Remove displayed blocked term</option>
                <option value="unallow">Remove exact exception</option>
              </select>
            </label>
            <label>
              Reason
              <textarea name="reason" required maxLength={600} />
            </label>
            <label className="tick">
              <input type="checkbox" name="confirm" required />
              Confirm rule change
            </label>
            <Submit>Save</Submit>
          </fieldset>
        </form>
      </details>
      <details>
        <summary>Profile storage and cleanup</summary>
        {usage ? (
          <>
            <p>
              {usage.used} of {usage.capacity} slots in use ·{" "}
              {(usage.bytes / 1048576).toFixed(2)} MiB stored
            </p>
            <p>
              {usage.current} current · {usage.reserved} reserved ·{" "}
              {usage.backlog} ready for cleanup
            </p>
            <form action={change}>
              <fieldset>
                <legend>Shared picture limit</legend>
                <input type="hidden" name="decision" value="capacity" />
                <label>
                  Slots (1–4,096, up to 100 KiB each)
                  <input
                    type="number"
                    min={1}
                    max={4096}
                    name="slots"
                    required
                    defaultValue={usage.capacity}
                  />
                </label>
                <label>
                  Reason for audit log
                  <textarea name="reason" maxLength={600} required />
                </label>
                <label className="tick">
                  <input type="checkbox" name="confirm" required />
                  Confirm limit. Existing files stay in place. Uploads pause at
                  or above capacity.
                </label>
                <Submit>Update capacity</Submit>
              </fieldset>
            </form>
          </>
        ) : (
          <p role="alert">Storage usage unavailable.</p>
        )}
        <form action={change}>
          <input type="hidden" name="decision" value="cleanup" />
          <label className="tick">
            <input type="checkbox" name="confirm" required />
            Delete up to 20 obsolete or abandoned profile files. Current
            pictures are protected.
          </label>
          <Submit>Clean up</Submit>
        </form>
      </details>
    </>
  );
}
