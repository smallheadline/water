import { Submit } from "../../feedback";
import { manage } from "./actions";
type Site = {
  id: string;
  name: string;
  address: string;
  handle: string;
  kind: string;
  revision: number;
  status: string;
  condition: string;
  removed: string | null;
};
type Account = {
  picture?: string;
  reports: number;
  id: string;
  handle: string;
  role: string;
  state: string;
  excluded: boolean;
  test: boolean;
  provisional: boolean;
};
type Inventory = {
  locations?: Site[];
  users?: Account[];
  total: number;
  reported: number;
  handle: string;
  inspections: { id: string; name: string; credit: number; status: string }[];
};
const actions = {
  unpublish: "Unpublish immediately",
  remove: "Remove from active records",
  block: "Remove and block repeat submissions",
  recover: "Recover as suspended and unblock",
  purge: "Permanently delete location",
  suspend: "Suspend until restored",
  resume: "Restore access",
  provisional: "Return to provisional status for fraudulent qualification",
  ban: "Permanently ban",
  sessions: "Revoke portal sessions",
  reset: "Block username and require a new one",
  exclude: "Disqualify from monthly competition",
  include: "Reinstate competition access",
  picture: "Remove profile picture",
  reverse: "Reverse credit",
  delete: "Delete account and retain audit history",
};
type Op = keyof typeof actions;
function Action({
  id,
  choices,
  site,
}: {
  id: string;
  choices: Op[];
  site?: Site;
}) {
  const destructive = choices[0] === "purge" || choices[0] === "delete";
  return (
    <form action={manage}>
      <input type="hidden" name="type" value={site ? "location" : "user"} />
      <input type="hidden" name="target" value={id} />
      {site && <input type="hidden" name="revision" value={site.revision} />}
      <fieldset>
        <legend>
          {destructive ? "Permanent action" : "Administrative action"}
        </legend>
        <label>
          Action
          <select name="operation" required defaultValue="">
            <option disabled value="">
              Choose action
            </option>
            {choices.map((k) => (
              <option value={k} key={k}>
                {actions[k]}
              </option>
            ))}
          </select>
        </label>
        {destructive && (
          <label>
            Type DELETE {id}
            <input name="phrase" autoComplete="off" required />
          </label>
        )}
        <label>
          Reason for audit log
          <textarea name="reason" maxLength={600} required />
        </label>
        <label className="tick">
          <input type="checkbox" name="confirm" required />I reviewed this
          record and confirm the selected action.
        </label>
        <Submit>Confirm change</Submit>
      </fieldset>
    </form>
  );
}

export default function Management({
  tab,
  data,
  q,
  filter,
  kind,
}: {
  tab: string;
  data: Inventory;
  q: string;
  filter: string;
  kind: string;
}) {
  if (tab === "history")
    return (
      <>
        <h2>Inspections · {data.handle}</h2>
        <p>{data.total} results</p>
        {data.inspections.map((i) => (
          <div key={i.id}>
            <a href={"/admin/inspection/" + i.id}>
              {i.name} · {i.status}
            </a>
            {i.credit > 0 && (
              <details>
                <summary>Reverse {i.credit / 2} points</summary>
                <Action id={i.id} choices={["reverse"]} />
              </details>
            )}
          </div>
        ))}
      </>
    );
  const users = tab === "users",
    accounts = data.users ?? [],
    sites = data.locations ?? [];
  return (
    <>
      <form method="get">
        <input type="hidden" name="tab" value={tab} />
        <label>
          {users
            ? "Search by username, ID or role"
            : "Search by name, address, city or contributor"}
          <input type="search" name="q" defaultValue={q} maxLength={100} />
        </label>
        {!users && (
          <label>
            Location type
            <select name="kind" defaultValue={kind}>
              <option value="">All</option>
              <option>business</option>
              <option>fountain</option>
            </select>
          </label>
        )}
        <label>
          Status
          <select name="filter" defaultValue={filter}>
            <option value="">All</option>
            {(users
              ? [
                  "reported",
                  "active",
                  "suspended",
                  "revoked",
                  "banned",
                  "deleted",
                  "provisional",
                  "verified",
                ]
              : [
                  "published",
                  "suspended",
                  "removed",
                  "blocked",
                  "working",
                  "broken",
                  "seasonal_unavailable",
                  "unknown",
                ]
            ).map((v) => (
              <option key={v} value={v}>
                {v.replaceAll("_", " ")}
              </option>
            ))}
          </select>
        </label>

        <button className="save" type="submit">
          Search
        </button>
      </form>
      {users && (
        <p>
          {data.reported} reported pictures · reported accounts appear first
        </p>
      )}
      <p role="status">{data.total} results</p>
      {users
        ? accounts.map((u) => (
            <details key={u.id} className="record">
              <summary>
                {u.handle} · {u.role} · {u.state}
              </summary>
              <small>{u.id}</small>
              {u.picture && (
                <div>
                  <img
                    src={"/api/profile/image?id=" + u.picture}
                    alt="Current profile picture"
                    width={100}
                    height={100}
                    loading="lazy"
                  />
                  <b>{u.reports} reports</b>
                  <Action id={u.picture} choices={["picture"]} />
                </div>
              )}
              <p>
                {u.test ? "Test account · " : ""}
                {u.provisional ? "Provisional" : "Verified"}
                {u.excluded ? " · Disqualified" : ""}
              </p>
              {u.role === "volunteer" && (
                <>
                  {u.state !== "deleted" && u.state !== "banned" && (
                    <Action
                      id={u.id}
                      choices={[
                        ...(u.state === "active"
                          ? ["suspend" as const]
                          : u.state === "suspended"
                            ? ["resume" as const]
                            : []),
                        ...(u.state === "active" && !u.provisional && !u.test
                          ? ["provisional" as const]
                          : []),
                        "sessions",
                        "reset",
                        u.excluded ? "include" : "exclude",
                        "ban",
                      ]}
                    />
                  )}
                  <details>
                    <summary>
                      {u.state === "deleted"
                        ? "Retry Auth deletion"
                        : "Delete account"}
                    </summary>
                    <p>
                      Permanent. Remove sign-in and hide the profile. Retain
                      contributions, service records and audit history.
                    </p>
                    <Action id={u.id} choices={["delete"]} />
                  </details>
                </>
              )}

              <a href={"?tab=history&member=" + u.id}>View inspections</a>
            </details>
          ))
        : sites.map((s) => (
            <details className="record" key={s.id}>
              <summary>
                {s.name} · {s.status}
              </summary>
              <p>
                {s.kind} · {s.condition.replaceAll("_", " ")} · {s.address} ·{" "}
                {s.handle || "No contributor recorded"}
              </p>
              {!s.removed && (
                <a href={"/admin/location/" + s.id}>
                  Edit, inspect or restore publication
                </a>
              )}
              <p>
                Recovery leaves the site unpublished. Reinspect before restoring
                publication.
              </p>
              <Action
                id={s.id}
                site={s}
                choices={
                  s.removed
                    ? ["recover"]
                    : s.status === "published"
                      ? ["unpublish", "remove", "block"]
                      : ["remove", "block"]
                }
              />
              {s.status === "removed" && (
                <details>
                  <summary>Permanent deletion</summary>
                  <p>
                    Only unlinked records removed at least 30 days ago. Confirm
                    retention requirements are satisfied. Verification history
                    is retained.
                  </p>
                  <Action id={s.id} site={s} choices={["purge"]} />
                </details>
              )}
            </details>
          ))}
    </>
  );
}
