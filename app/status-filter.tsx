"use client";
import { useEffect, useState } from "react";
import { statuses, type Filter, type Site } from "../lib/water";
import { useLanguage } from "./language";

// Re-evaluate deadlines even if a tab stays open or resumes from sleep.
export function useDeadlines(sites: Site[] | null) {
  const [tick, refresh] = useState(0);
  const now = Date.now();
  const deadline = sites?.reduce((next, site) => {
    const due = Date.parse(site.dueAt);
    return due > now ? Math.min(next, due) : next;
  }, Infinity);
  useEffect(() => {
    const check = () => refresh((v) => v + 1);
    if (!deadline || !Number.isFinite(deadline)) return;
    const resume = () => {
      if (!document.hidden && deadline <= Date.now()) check();
    };
    const timer = setTimeout(
      check,
      Math.min(2147483647, Math.max(1, deadline - Date.now() + 1)),
    );
    document.addEventListener("visibilitychange", resume);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [deadline, tick]);
  return tick;
}

export function StatusFilter({
  value,
  change,
  legend = false,
}: {
  value: Filter;
  change: (value: Filter) => void;
  legend?: boolean;
}) {
  const { t, es } = useLanguage();
  const options = Object.entries(statuses);
  return (
    <div className="water-filter">
      <select
        aria-label={t("Water availability", "Disponibilidad de agua")}
        value={value}
        onChange={(e) => change(e.target.value as Filter)}
      >
        <option value="all">
          {t(
            "All recorded infrastructure",
            "Toda la infraestructura registrada",
          )}
        </option>
        {options.map(([key, labels]) => (
          <option key={key} value={key}>
            {labels[es ? 1 : 0]}
          </option>
        ))}
      </select>
      {legend && (
        <>
          {" "}
          <ul aria-label={t("Map legend", "Leyenda del mapa")}>
            {options.map(([key, labels]) => (
              <li key={key}>
                <span data-water={key} aria-hidden="true">
                  <svg viewBox="0 0 24 24">
                    <path d={labels[2]} />
                  </svg>
                </span>
                {labels[es ? 1 : 0]}
              </li>
            ))}
          </ul>
          <small>
            {t(
              "Possible seasonal closures are unconfirmed.",
              "Los posibles cierres estacionales figuran sin confirmar.",
            )}
          </small>
        </>
      )}
    </div>
  );
}
