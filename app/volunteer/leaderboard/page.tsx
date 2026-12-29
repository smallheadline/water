import { member } from "../member";
import { Avatar } from "../summary";
export default async function Leaderboard({
  searchParams,
}: {
  searchParams: Promise<{ period?: string }>;
}) {
  const { period } = await searchParams;
  const range = period === "month" || period === "week" ? period : "all";
  const user = await member(range);
  return (
    <div className="field" role="main">
      <div className="field-wrap">
        <a href="/volunteer">← Volunteer portal</a>
        <h1>Volunteer leaderboard</h1>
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
        <p>
          Central time · Weeks start Monday. Ties sort by username. Plan visits
          for need and safety, never for speed.
        </p>
        {!user ? (
          <p role="alert">Rankings unavailable.</p>
        ) : (
          <>
            <a href="/volunteer/profile">
              {user.rank ? "Your rank · #" + user.rank : "Not ranked"} · Manage
              visibility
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
                  <p>
                    {row.units / 2} points · {row.fountains} fountains ·{" "}
                    {row.businesses} businesses · {row.visits} reinspections
                  </p>
                </div>
              </section>
            ))}
          </>
        )}
      </div>
    </div>
  );
}
