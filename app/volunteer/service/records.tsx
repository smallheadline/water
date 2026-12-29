import { fieldSession } from "../../../lib/session";
import { administrator } from "../../admin/access";
import { redirect } from "next/navigation";
import { Submit } from "../../feedback";
export type RecordRow = {
  id: string;
  started: string;
  handle: string;
  minutes: number;
  credited: number | null;
  activity: string;
  description: string;
  inspection: string | null;
  status: string;
  comment: string | null;
  reviewed: string | null;
};
export async function records(everyone = false) {
  const session = everyone ? await administrator() : await fieldSession();
  if (!session) redirect("/login");
  const { data, error } = await session.client.rpc("service_records", {
    everyone,
  });
  return error || !Array.isArray(data) ? null : (data as RecordRow[]);
}
async function review(form: FormData) {
  "use server";
  const { client } = await administrator();
  const { error } = await client.rpc("review_service", {
    target: form.get("target"),
    decision: form.get("decision"),
    duration: Number(form.get("duration")) || null,
    reason: form.get("reason"),
  });
  redirect("/admin/service?status=" + (error ? "failed" : "saved"));
}
export function ServiceList({
  rows,
  admin = false,
  status,
}: {
  rows: RecordRow[] | null;
  admin?: boolean;
  status?: string;
}) {
  const total = (value: string) =>
    rows?.reduce(
      (sum, r) => sum + (r.status === value ? (r.credited ?? r.minutes) : 0),
      0,
    ) ?? 0;
  const hours = (n: number) => Math.floor(n / 60) + " h " + (n % 60) + " min";
  return (
    <>
      <h1>Service hours</h1>
      {status && (
        <p role={status === "saved" ? "status" : "alert"}>
          {status === "saved"
            ? "Recorded."
            : "Unable to save. Check dates, duration, overlaps and review status."}
        </p>
      )}
      <p>
        Central time · ARWater records only. School or external credit is not
        guaranteed.
      </p>
      {!rows ? (
        <p role="alert">Records unavailable.</p>
      ) : (
        <>
          <b>
            Pending {hours(total("pending"))} · Approved{" "}
            {hours(total("approved"))}
          </b>
          <a
            href={admin ? "/admin/service/export" : "/volunteer/service/export"}
            download
          >
            Download service records (CSV)
          </a>
          {!rows.length && <p>No hours submitted.</p>}
          {rows.map((r) => (
            <details key={r.id}>
              <summary>
                {r.started.slice(0, 16).replace("T", " ")} ·{" "}
                {admin && r.handle + " · "}
                {r.activity} · {hours(r.credited ?? r.minutes)} · {r.status}
              </summary>
              <p>{r.description}</p>
              <p>Requested · {r.minutes} minutes</p>
              {r.comment && <p>Review · {r.comment}</p>}
              {r.inspection && <p>Inspection · {r.inspection}</p>}
              {admin && r.status === "pending" && (
                <form action={review}>
                  <input type="hidden" name="target" value={r.id} />
                  <label>
                    Decision
                    <select name="decision">
                      <option value="approve">Approve as requested</option>
                      <option value="correct">Approve fewer minutes</option>
                      <option value="reject">Reject</option>
                    </select>
                  </label>
                  <label>
                    Corrected minutes, if reduced
                    <input
                      type="number"
                      min="1"
                      max={r.minutes}
                      name="duration"
                    />
                  </label>
                  <label>
                    Reason shared with volunteer
                    <textarea name="reason" required maxLength={400} />
                  </label>
                  <Submit>Record review</Submit>
                </form>
              )}
            </details>
          ))}
        </>
      )}
    </>
  );
}
