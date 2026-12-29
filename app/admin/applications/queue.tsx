"use client";
import { useState } from "react";
import { useFormStatus } from "react-dom";
import { decide } from "./actions";
type Application = {
  id: string;
  preferred: string;
  email: string;
  area: string;
  membership: boolean | null;
  affiliation: string;
  reason: string;
  created: string;
  state: string;
  attempts: number;
  approval_until: string | null;
  onboarding_until: string | null;
  history: { action: string; note: string; actor: string; at: string }[];
};
type Member = { id: string; handle: string; state: string; training: string };
const date = (at: string) =>
  new Date(at).toLocaleString("en-US", { timeZone: "America/Chicago" });
function expired(a: Application) {
  const deadline = a.onboarding_until ?? a.approval_until;
  return !!deadline && Date.parse(deadline) <= Date.now();
}
function Decisions({ choices }: { choices: string[] }) {
  const { pending } = useFormStatus();
  return (
    <div className="choices">
      {choices.map((key) => (
        <button key={key} name="decision" value={key} disabled={pending}>
          {key === "invite"
            ? "Send invitation"
            : key === "renew"
              ? "Renew approval"
              : key === "clarification"
                ? "Log clarification request"
                : key === "note"
                  ? "Save note"
                  : key[0].toUpperCase() + key.slice(1)}
        </button>
      ))}
      {pending && <p role="status">Processing…</p>}
    </div>
  );
}
function Change({ id, choices }: { id: string; choices: string[] }) {
  return (
    <form action={decide}>
      <input type="hidden" name="target" value={id} />
      <label>
        Private note or reason
        <textarea required name="reason" maxLength={600} />
      </label>
      <Decisions choices={choices} />
    </form>
  );
}
export default function Queue({
  applications,
  members,
}: {
  applications: Application[];
  members: Member[];
}) {
  const [query, search] = useState(""),
    [filter, change] = useState("all");
  const matches = applications.filter(
    (a) =>
      (filter === "all" || filter === a.state) &&
      [a.preferred, a.email, a.affiliation]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  return (
    <>
      <label>
        Search applications
        <input
          type="search"
          autoComplete="off"
          onChange={(e) => search(e.target.value)}
        />
      </label>
      <label>
        Status
        <select onChange={(e) => change(e.target.value)}>
          {[
            "all",
            "pending",
            "clarification",
            "approved",
            "sending",
            "sent",
            "failed",
            "joined",
            "rejected",
          ].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </label>
      <p role="status">{matches.length} applications · Central time</p>
      <p>
        Applicants supply unverified addresses. Check participation before
        approving. Send within seven days. Onboarding closes seven days after
        the first successful send. Resending replaces the invitation without
        extending that window. Allow five minutes between attempts, up to five
        per day. Sent means requested, not confirmed delivery. For
        clarification, email the applicant and record the request here.
      </p>
      {matches.map((a) => (
        <details key={a.id}>
          <summary>
            {a.preferred} · {a.state}{" "}
            {!["joined", "rejected"].includes(a.state) && expired(a)
              ? "(expired)"
              : ""}{" "}
            · {date(a.created)}
          </summary>
          <a
            href={
              "mailto:" +
              encodeURIComponent(a.email).replace("%40", "@") +
              "?subject=ARWater%20volunteer%20application"
            }
          >
            {a.email}
          </a>
          <p>
            {a.area} · FSSP membership{" "}
            {a.membership === null
              ? "unspecified"
              : a.membership
                ? "yes"
                : "no"}{" "}
            · {a.affiliation || "No affiliation listed"}
          </p>
          <p>{a.reason}</p>
          <p>
            Invitation attempts · {a.attempts}{" "}
            {a.onboarding_until
              ? " · Complete by " + date(a.onboarding_until)
              : a.approval_until
                ? " · Invite by " + date(a.approval_until)
                : ""}
          </p>
          <Change
            id={a.id}
            choices={[
              "note",
              ...(["pending", "clarification"].includes(a.state)
                ? ["clarification", "approve"]
                : []),
              ...(["approved", "sending", "sent", "failed"].includes(a.state)
                ? [expired(a) ? "renew" : "invite"]
                : []),
              ...(!["joined", "rejected"].includes(a.state) ? ["reject"] : []),
            ]}
          />
          <h2>History</h2>
          {a.history.map((e, i) => (
            <p key={i}>
              {date(e.at)} · {e.actor} · {e.action} {e.note}
            </p>
          ))}
        </details>
      ))}
      <h2>Volunteer access</h2>
      <p>
        Suspensions can be lifted. Revocations require a database operator to
        reverse.
      </p>
      {members.map((m) => (
        <details key={m.id}>
          <summary>
            {m.handle} · {m.state} · {m.training || "Manual grant"}
          </summary>
          {m.state !== "revoked" && (
            <Change
              id={m.id}
              choices={[m.state === "active" ? "suspend" : "resume", "revoke"]}
            />
          )}
        </details>
      ))}
    </>
  );
}
