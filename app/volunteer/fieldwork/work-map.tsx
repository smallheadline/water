"use client";
import { useDeadlines } from "../../status-filter";
import dynamic from "next/dynamic";
import { useState } from "react";
import {
  type ScheduledSite,
  type Site,
  overdue,
  classification,
  conditionLabel,
} from "../../../lib/water";
import { LoadingWater } from "../../ui";
const Map = dynamic(() => import("../../map"), {
  ssr: false,
  loading: () => <LoadingWater>Loading map…</LoadingWater>,
});
export default function WorkMap({ sites }: { sites: ScheduledSite[] }) {
  const [selected, select] = useState<Site>();
  const [view, filter] = useState("all");
  useDeadlines(sites);
  const shown = sites.filter(
    (s) =>
      view === "all" ||
      (view === "overdue" ? overdue(s) : classification(s) !== "available"),
  );
  return (
    <>
      <label>
        Visits to show
        <select
          value={view}
          onChange={(e) => {
            filter(e.target.value);
            select(undefined);
          }}
        >
          <option value="all">All scheduled visits</option>
          <option value="overdue">Overdue verification</option>
          <option value="attention">Unavailable or unconfirmed</option>
        </select>
      </label>
      <div className="work-map">
        <Map sites={shown} select={select} selected={selected} />
      </div>
      {!shown.length && <p className="blank">No sites match this view.</p>}
      {selected && (
        <div className="blank">
          <h2>{selected.name}</h2>
          <p>
            {selected.address} · {conditionLabel(selected)}
          </p>
          <small>
            Take a new reading and record current findings. Early repeat visits
            may not earn points.
          </small>
          <a
            href={
              "/volunteer/collect?reinspect=" +
              selected.id +
              "&kind=" +
              selected.kind
            }
          >
            Start field reinspection
          </a>
        </div>
      )}
      {shown.map((s) => (
        <button key={s.id} className="site-row" onClick={() => select(s)}>
          {s.name} · Target{" "}
          {new Date(s.targetAt).toLocaleDateString("en-US", {
            timeZone: "America/Chicago",
          })}{" "}
          · Verify by{" "}
          {new Date(s.dueAt!).toLocaleDateString("en-US", {
            timeZone: "America/Chicago",
          })}
          <small>
            {s.address} · {conditionLabel(s)}
          </small>
        </button>
      ))}
    </>
  );
}
