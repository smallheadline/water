import { fieldSession } from "../../../lib/session";
import { redirect } from "next/navigation";
import { Submit } from "../../feedback";
import { ServiceList, records } from "./records";
async function log(form: FormData) {
  "use server";
  const user = await fieldSession();
  if (!user) redirect("/login");
  const start_time = form.get("start");
  const { error } = await user.client.rpc("log_service", {
    start_time,
    duration: Number(form.get("minutes")),
    category: form.get("category"),
    details: form.get("details"),
    link: form.get("link") || null,
  });
  redirect("/volunteer/service?status=" + (error ? "failed" : "saved"));
}
export default async function Service({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const user = await fieldSession();
  if (!user) redirect("/login");
  const { data } = await user.client
    .from("submissions")
    .select("id,name,created_at")
    .order("created_at", { ascending: false })
    .limit(100);
  return (
    <div className="field" role="main">
      <div className="field-wrap program">
        <a href="/volunteer">← Volunteer portal</a>
        <ServiceList
          rows={await records()}
          status={(await searchParams).status}
        />
        <form action={log}>
          <fieldset>
            <legend>Log service</legend>
            <p>
              Use Fort Smith time. Submit completed work from the last 90 days,
              up to eight hours per day. Split shifts at midnight. Leave
              personal information out of descriptions.
            </p>
            <label>
              Start date and time
              <input required type="datetime-local" name="start" />
            </label>
            <label>
              Duration in minutes
              <input type="number" name="minutes" min="1" max="480" required />
            </label>
            <label>
              Activity
              <select name="category">
                {[
                  "Inspection",
                  "Reinspection",
                  "Outreach",
                  "Training",
                  "Other",
                ].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <label>
              Work performed (5–400 characters)
              <textarea required name="details" minLength={5} maxLength={400} />
            </label>
            <label>
              Related inspection (optional)
              <select name="link">
                <option value="">None</option>
                {data?.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.created_at.slice(0, 10)} · {s.name}
                  </option>
                ))}
              </select>
            </label>
          </fieldset>
          <Submit>Submit hours</Submit>
        </form>
      </div>
    </div>
  );
}
