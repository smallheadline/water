import {
  Droplet,
  Compass,
  Waves,
  Award,
  ClipboardPlus,
  Files,
  Trophy,
  MapPinned,
  UserRound,
  ShieldCheck,
} from "lucide-react";
import { member, localDate, type Summary } from "./member";
import { progression } from "../../lib/progress";
import { classification } from "../../lib/water";
import { schedule } from "./schedule";
import { fieldSession } from "../../lib/session";
import { Suspense } from "react";
import { Skeleton } from "../ui";

export function Avatar({
  username,
  avatar,
  picture,
}: {
  username: string;
  avatar: string;
  picture?: string;
}) {
  const Icon =
    avatar === "drop"
      ? Droplet
      : avatar === "river"
        ? Waves
        : avatar === "compass"
          ? Compass
          : null;
  return (
    <span className="portrait" aria-hidden="true">
      {picture ? (
        <img
          src={"/api/profile/image?id=" + picture}
          width={48}
          height={48}
          alt=""
          loading="lazy"
        />
      ) : Icon ? (
        <Icon />
      ) : (
        username.slice(0, 2).toUpperCase()
      )}
    </span>
  );
}
export function Standing({ user }: { user: Summary }) {
  const p = progression(user.milestones);
  const recent = user.history.filter(
    (item) => Date.parse(item.awarded) > Date.now() - 7 * 86400000,
  ).length;
  const prior = progression(
    user.milestones.slice(0, user.milestones.length - recent),
  );
  return (
    <section className="standing">
      <div className="identity">
        <Avatar {...user} />
        <div>
          <h2>{user.username}</h2>
          <p>
            Level {p.level} · {p.title}
          </p>
        </div>
      </div>
      <div className="score">
        {p.points} points · {user.rank ? "Rank #" + user.rank : "Unranked"}
      </div>
      {p.next ? (
        <>
          <progress
            value={p.points}
            max={p.next[0]}
            aria-label="Level progress"
          />
          <small>
            {p.next[0] - p.points} points to {p.next[1]}
          </small>
        </>
      ) : (
        <p role="status">Highest level reached</p>
      )}
      <p>Member since {localDate(user.since)}</p>
      <p>
        {user.accepted} accepted · {user.completed} reinspections completed
      </p>
      <h3>Achievements</h3>
      {p.level > prior.level && (
        <p role="status" className="milestone">
          New level this week · {p.title}
        </p>
      )}
      {p.badges.length > prior.badges.length && (
        <p role="status" className="milestone">
          Badge this week · {p.badges.at(-1)}
        </p>
      )}
      {p.badges.length ? (
        <div className="medals" role="status">
          {p.badges
            .slice()
            .reverse()
            .map((title, i) => (
              <span className="badge" key={title}>
                <Award size={16} />
                {i === 0 ? "Latest · " : ""}
                {title}
              </span>
            ))}
        </div>
      ) : (
        <p>No badges yet.</p>
      )}
    </section>
  );
}
export async function Personal() {
  const user = await member();
  if (!user)
    return (
      <p role="alert">
        Contribution statistics unavailable. Field tools are still available.
      </p>
    );
  return (
    <>
      {!user.chosen && (
        <a className="prompt" href="/volunteer/profile">
          Choose a username and set your privacy preferences →
        </a>
      )}
      <Standing user={user} />
      <div className="tallies">
        {["pending", "accepted", "rejected"].map((key) => (
          <a href={"/volunteer/submissions?status=" + key} key={key}>
            <b>{user[key as "pending" | "accepted" | "rejected"]}</b>
            {key === "rejected"
              ? "Rejected · see feedback"
              : key === "pending"
                ? "Pending review"
                : "Accepted"}
          </a>
        ))}
      </div>
      <h2>Recent contributions</h2>
      {user.history.length ? (
        user.history.map((h, i) => (
          <p key={i}>
            {localDate(h.awarded)} ·{" "}
            {h.category === "visit" ? "Reinspection" : h.category}{" "}
            <b>+{h.units / 2}</b>
          </p>
        ))
      ) : (
        <p>No credited fieldwork yet.</p>
      )}
    </>
  );
}
async function Opportunities() {
  const due = await schedule();
  if (!due) return <p role="alert">Fieldwork list unavailable.</p>;

  return (
    <div>
      <h2>Fieldwork · Next 14 days</h2>
      <p>
        {due.length
          ? due.length + " upcoming, overdue or needing attention."
          : "No upcoming visits or flagged conditions."}
      </p>
      {due.slice(0, 3).map((s) => (
        <p key={s.id}>
          <a href="/volunteer/fieldwork">{s.name}</a> ·{" "}
          {classification(s) !== "available"
            ? "Check condition"
            : "Target " + localDate(s.targetAt)}
        </p>
      ))}
      <small>
        Coordinate with FSSP. Only visit safe, accessible public areas. Never
        rush or trespass.
      </small>
    </div>
  );
}
export async function VolunteerTools({ admin }: { admin: boolean }) {
  const session = await fieldSession();
  const state = !admin && (await session?.client.rpc("my_qualification"))?.data;
  return (
    <>
      {state && (
        <p role="status">
          {state === "verified"
            ? "Verified volunteer"
            : state === "pending"
              ? "Provisional · Pending observations must be reviewed before you can submit again. Check My submissions."
              : "Provisional · Submit one observation. After acceptance you can submit more. Up to four attempts per day."}
        </p>
      )}
      <nav className="tasks" aria-label="Portal tools">
        {state !== "pending" && (
          <a href="/volunteer/collect">
            <ClipboardPlus />
            New field inspection
          </a>
        )}
        <a href="/volunteer/submissions">
          <Files />
          My submissions
        </a>
        <a href="/volunteer/service">Service hours</a>
        <a href="/volunteer/profile">
          <UserRound />
          Profile & privacy
        </a>
        <a href="/volunteer/leaderboard">
          <Trophy />
          Leaderboard
        </a>
        <a href="/volunteer/fieldwork">
          <MapPinned />
          Reinspection map
        </a>
        {admin && (
          <a href="/admin">
            <ShieldCheck />
            Open administrator portal
          </a>
        )}
      </nav>
      <Suspense fallback={<Skeleton />}>
        <Personal />
      </Suspense>

      <Suspense fallback={<Skeleton />}>
        <Opportunities />
      </Suspense>
    </>
  );
}
