import { redirect } from "next/navigation";
import { fieldSession } from "../../../lib/session";
export function currentMonth() {
  const date = new Date();
  const part = (unit: "year" | "month") =>
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Chicago",
      [unit]: unit === "month" ? "2-digit" : "numeric",
    }).format(date);
  return part("year") + "-" + part("month");
}
type Month = {
  start: string;
  end: string;
  prize: string | null;
  finalized: string | null;
  changed: boolean;
  final_board: Month["board"] | null;
  board: { rank: number; handle: string; units: number }[];
};
export async function MonthBoard({ month }: { month?: string }) {
  const user = await fieldSession();
  if (!user) redirect("/login");
  const current = currentMonth();
  const selected =
    month && /^\d{4}-\d\d$/.test(month) && month <= current ? month : current;
  const { data, error } = await user.client.rpc("month_results", {
    period: selected + "-01",
  });
  const result: Month | null = error ? null : data;
  return (
    <div className="program">
      <form>
        <input type="hidden" name="period" value="month" />
        <label>
          Competition month
          <input
            type="month"
            required
            name="month"
            max={current}
            defaultValue={selected}
          />
        </label>
        <button className="save">View results</button>
      </form>
      {!result ? (
        <p role="alert">Standings unavailable.</p>
      ) : (
        <>
          <h2>
            {result.start} through {result.end}
          </h2>
          <p>
            Fort Smith time · One point for a new source, half a point for an
            eligible return visit. Tied scores share rank. Only volunteers who
            opt in and earn points appear.
          </p>
          {result.finalized ? (
            <>
              <h2>Finalized results · {result.finalized.slice(0, 10)}</h2>
              <p>
                Scores and ranks at review. Hidden or ineligible accounts are
                omitted. Prize decisions require separate administrator review.
              </p>
              {!result.final_board?.length && (
                <p>No visible finalized scores.</p>
              )}
              {result.final_board?.map((r) => (
                <article key={r.handle}>
                  #{r.rank} · <b>{r.handle}</b> · {r.units / 2} points
                </article>
              ))}
              <h2>Current standings</h2>
              <p>
                Includes subsequent corrections and eligibility changes. This
                view does not decide prizes.
              </p>
              {result.changed && (
                <p role="status">Standings have changed since final review.</p>
              )}
            </>
          ) : (
            <h2>
              {selected === current ? "In progress" : "Awaiting final review"}
            </h2>
          )}
          {result.prize && <p>Prize description · {result.prize}</p>}
          {!result.board.length && <p>No qualifying scores.</p>}
          {result.board.map((r) => (
            <article key={r.handle}>
              #{r.rank} · <b>{r.handle}</b> · {r.units / 2} points
            </article>
          ))}
        </>
      )}
    </div>
  );
}
