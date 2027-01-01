import { pageNumber } from "../../pagination";
import { administrator } from "../access";
import { MonthBoard, currentMonth } from "../../volunteer/leaderboard/month";
import { Submit } from "../../feedback";
import { redirect } from "next/navigation";
async function update(form: FormData) {
  "use server";
  const { client } = await administrator();
  const period = form.get("month") ? form.get("month") + "-01" : null;
  const { error } = await client.rpc("manage_program", {
    decision: form.get("decision"),
    period,
    setting: form.get("setting"),
    reason: form.get("reason"),
  });
  redirect(
    "/admin/program?status=" +
      (error ? "failed" : "saved") +
      (period ? "&month=" + encodeURIComponent(period.slice(0, 7)) : ""),
  );
}
export default async function Program({
  searchParams,
}: {
  searchParams: Promise<{
    month?: string;
    status?: string;
    page?: string;
    final?: string;
  }>;
}) {
  const { client } = await administrator();
  const { data } = await client.rpc("routine_days");
  const { month, status, page, final } = await searchParams;
  const now = currentMonth();
  return (
    <div className="program">
      <h1>Monthly competitions</h1>
      {status && (
        <p role={status === "saved" ? "status" : "alert"}>
          {status === "saved"
            ? "Recorded."
            : "Check the month, finalization status and settings."}
        </p>
      )}
      <MonthBoard
        month={month}
        page={pageNumber(page)}
        final={pageNumber(final)}
      />
      {month && /^\d{4}-\d\d$/.test(month) && month < now && (
        <form action={update}>
          <input type="hidden" name="decision" value="finalize" />
          <input type="hidden" name="month" value={month} />
          <label>
            Review notes
            <textarea required name="reason" maxLength={500} />
          </label>
          <Submit>{"Finalize " + month}</Submit>
        </form>
      )}
      <details>
        <summary>Prize description</summary>
        <form action={update}>
          <input type="hidden" name="decision" value="prize" />
          <label>
            Month
            <input
              name="month"
              type="month"
              min={now}
              defaultValue={now}
              required
            />
          </label>
          <label>
            Optional description (clear to remove)
            <input name="setting" maxLength={160} />
          </label>
          <label>
            Reason
            <input name="reason" maxLength={500} required />
          </label>
          <Submit>Save description</Submit>
        </form>
      </details>
      <h2>Routine inspections</h2>
      <p>
        Existing verification deadlines still apply. Repeat credit requires at
        least 21 days, even with a shorter target.
      </p>
      <form action={update}>
        <input type="hidden" name="decision" value="target" />
        <label>
          Target interval in days
          <input
            type="number"
            name="setting"
            min="1"
            max="90"
            defaultValue={data}
            required
          />
        </label>
        <label>
          Reason
          <input name="reason" required maxLength={500} />
        </label>
        <Submit>Save interval</Submit>
      </form>
    </div>
  );
}
