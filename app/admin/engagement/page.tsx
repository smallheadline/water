import { Pagination, pageNumber } from "../../pagination";
import { redirect } from "next/navigation";
import { administrator } from "../access";
import { engagement, metrics } from "./data";
import { Submit } from "../../feedback";
import { localDate } from "../../volunteer/member";
async function moderate(form: FormData) {
  "use server";
  const { client } = await administrator();
  const { error } = await client.rpc("moderate", {
    p_target: String(form.get("target")),
    p_action: String(form.get("action")),
    p_reason: String(form.get("reason")),
  });
  redirect("/admin/engagement?result=" + (error ? "failed" : "saved"));
}
function Decision({
  target,
  action,
}: {
  target: string;
  action: "reset" | "resolve" | "reverse";
}) {
  return (
    <details>
      <summary>
        {
          {
            reset: "Remove username",
            resolve: "Moderate report",
            reverse: "Reverse award",
          }[action]
        }
      </summary>
      <form className="review-form" action={moderate}>
        <input type="hidden" name="target" value={target} />
        {action === "resolve" ? (
          <label>
            Outcome
            <select name="action">
              <option value="resolve">Resolved after investigation</option>
              <option value="dismiss">Dismiss</option>
            </select>
          </label>
        ) : (
          <input type="hidden" name="action" value={action} />
        )}
        <label>
          Reason for audit log
          <textarea required maxLength={3000} name="reason" />
        </label>
        <label className="attest">
          <input type="checkbox" required />I reviewed this record.{" "}
          {action === "reset"
            ? "Block this name and remove the user from rankings until they opt in again."
            : action === "reverse"
              ? "Permanently revoke this credit. Site publication is managed separately."
              : "This decision does not update the location."}
        </label>
        <Submit>Confirm decision</Submit>
      </form>
    </details>
  );
}
export default async function Management({
  searchParams,
}: {
  searchParams: Promise<{
    result?: string;
    members?: string;
    schedule?: string;
    ledger?: string;
    reports?: string;
  }>;
}) {
  const query = await searchParams;
  const { result } = query;
  const pages = {
    members: pageNumber(query.members),
    reports: pageNumber(query.reports),
    ledger: pageNumber(query.ledger),
    schedule: pageNumber(query.schedule),
  };
  const params = Object.fromEntries(
    Object.entries(pages).map(([k, v]) => [k, String(v)]),
  );
  const d = await engagement({
    p_members: pages.members,
    p_reports: pages.reports,
    p_ledger: pages.ledger,
    p_schedule: pages.schedule,
  });
  if (!d)
    return (
      <p role="alert">
        Unable to load engagement records. Check access and the Phase 6
        migration.
      </p>
    );
  return (
    <>
      <a href="/admin">← Dashboard</a>
      <h1>Project operations</h1>
      {result === "saved" && <p role="status">Decision recorded.</p>}
      {result === "failed" && (
        <p role="alert">
          Could not update. Check permissions and refresh the record.
        </p>
      )}
      <section className="board">
        <h2>Impact & participation</h2>
        <dl>
          {Object.entries(metrics(d)).map(([label, count]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{count}</dd>
            </div>
          ))}
        </dl>
        <a href="/admin/engagement/export" download>
          Download aggregate CSV
        </a>
      </section>
      <section className="board">
        <h2>Problem reports</h2>
        {!d.reports.length && <p>No reports awaiting review.</p>}
        {d.reports.map((r) => (
          <article key={r.id}>
            <a href={"/admin/location/" + r.location_id}>{r.name}</a> ·{" "}
            {localDate(r.created_at)}
            <p>{r.description}</p>
            <Decision target={r.id} action="resolve" />
          </article>
        ))}
        <Pagination
          page={pages.reports}
          total={d.counts.reports}
          field="reports"
          label="reports"
          params={params}
        />
      </section>
      <section className="board">
        <h2>Reinspection schedule</h2>
        <p>
          Open a location and edit the interval (1–90 days from verification) to
          set its verification deadline. Routine targets are separate.
        </p>
        {!d.schedule.length && <p>No public locations yet.</p>}
        {d.schedule.map((s) => (
          <article key={s.id}>
            <a href={"/admin/location/" + s.id}>{s.name}</a> ·{" "}
            {s.overdue ? "Overdue" : "Due"} {localDate(s.due)}
          </article>
        ))}
        <Pagination
          page={pages.schedule}
          total={d.counts.schedule}
          field="schedule"
          label="schedule"
          params={params}
        />
      </section>
      <section className="board">
        <h2>Volunteer accounts</h2>
        {d.members.map((m) => (
          <article key={m.handle}>
            <b>{m.handle}</b> · {m.role} · {m.contributions} credits ·{" "}
            {m.units / 2} points
            {m.chosen && m.role === "volunteer" && (
              <Decision target={m.assignment} action="reset" />
            )}
          </article>
        ))}
        <Pagination
          page={pages.members}
          total={d.counts.members}
          field="members"
          label="members"
          params={params}
        />
      </section>
      <section className="board">
        <h2>Points ledger</h2>
        {!d.ledger.length && <p>No points awarded yet.</p>}
        {d.ledger.map((l) => (
          <article key={l.inspection}>
            <a href={"/admin/inspection/" + l.inspection}>
              {l.handle} · {l.basis}
            </a>{" "}
            · {localDate(l.awarded)} · +{l.units / 2}
            <small>Reviewed by {l.approved_by ?? "former member"}</small>
            {l.reason ? (
              <p>
                Reversed −{l.units / 2} by {l.reversed_by ?? "former member"} ·{" "}
                {localDate(l.recorded!)} · {l.reason}
              </p>
            ) : (
              <Decision target={l.inspection} action="reverse" />
            )}
          </article>
        ))}
        <Pagination
          page={pages.ledger}
          total={d.counts.ledger}
          field="ledger"
          label="ledger"
          params={params}
        />
      </section>
    </>
  );
}
