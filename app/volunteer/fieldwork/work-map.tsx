"use client";
import dynamic from "next/dynamic";
import { useState } from "react";
import {
  type ScheduledSite,
  type Site,
  conditionLabel,
} from "../../../lib/water";
import { LoadingWater } from "../../ui";
const Map = dynamic(() => import("../../map"), {
  ssr: false,
  loading: () => <LoadingWater>Loading map…</LoadingWater>,
});
export default function WorkMap({ sites }: { sites: ScheduledSite[] }) {
  const [selected, select] = useState<Site>();
  const [onlyDue, filter] = useState(false);
  const shown = sites.filter((s) => !onlyDue || s.needsReinspection);
  return (
    <>
      <label className="tick">
        <input
          type="checkbox"
          checked={onlyDue}
          onChange={(e) => {
            filter(e.target.checked);
            select(undefined);
          }}
        />
        Show overdue verification deadlines only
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
          {(sites.some(
            (s) => s.id === selected.id && Date.parse(s.targetAt) <= Date.now(),
          ) ||
            selected.needsReinspection ||
            selected.operationalStatus !== "working") && (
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
          )}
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
