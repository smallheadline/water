import { Pagination, pageNumber } from "../../pagination";
import { PictureControl } from "../profile/control";
import { MonthBoard } from "./month";
import { member } from "../member";
import { Avatar } from "../summary";
export default async function Leaderboard({
  searchParams,
}: {
  searchParams: Promise<{
    period?: string;
    report?: string;
    page?: string;
    final?: string;
    month?: string;
  }>;
}) {
  const { period, month, report, page, final } = await searchParams;
  const current = pageNumber(page);
  const range = period === "month" || period === "week" ? period : "all";
  const user = range === "month" ? null : await member(range, current);
  return (
    <div className="field" role="main">
      <div className="field-wrap">
        <a href="/volunteer">← Volunteer portal</a>
        <h1>Volunteer leaderboard</h1>
        {report && (
          <p role="status">
            {report === "saved"
              ? "Picture reported."
              : "Could not report picture."}
          </p>
        )}
        <nav className="period">
          {Object.entries({
            all: "All time",
            month: "This month",
            week: "This week",
          }).map(([key, label]) => (
            <a
              key={key}
              href={"?period=" + key}
              aria-current={key === range ? "page" : undefined}
            >
              {label}
            </a>
          ))}
        </nav>
        {range === "month" ? (
          <>
            <MonthBoard
              month={month}
              page={current}
              final={pageNumber(final)}
            />
            <a href="/volunteer/profile">Manage visibility</a>
          </>
        ) : (
          <>
            {" "}
            <p>
              Weeks start Monday (Central time). Tied scores share rank.
              Prioritize safety on visits.
            </p>
            {!user ? (
              <p role="alert">Rankings unavailable.</p>
            ) : (
              <>
                <a href="/volunteer/profile">
                  {user.rank ? "Your rank · #" + user.rank : "Not ranked"} ·
                  Manage visibility
                </a>
                {!user.board.length && (
                  <p className="blank">No volunteers have opted in yet.</p>
                )}
                {user.board.map((row) => (
                  <section
                    key={row.username}
                    className="ranking"
                    data-me={row.me}
                    data-rank={row.rank}
                  >
                    <b>#{row.rank}</b>
                    <Avatar {...row} />
                    <div>
                      <h2>
                        {row.username}
                        {row.me ? " (you)" : ""}
                      </h2>
                      {row.picture && !row.me && (
                        <PictureControl ticket={row.picture} report />
                      )}
                      <p>
                        {row.units / 2} points · {row.fountains} fountains ·{" "}
                        {row.businesses} businesses · {row.visits} reinspections
                      </p>
                    </div>
                  </section>
                ))}
                <Pagination
                  page={current}
                  total={user.total}
                  params={{ period: range }}
                />
              </>
            )}
          </>
        )}{" "}
      </div>
    </div>
  );
}
