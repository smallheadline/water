import {
  Clock3,
  CheckCircle2,
  XCircle,
  PauseCircle,
  Wrench,
  CalendarClock,
  Snowflake,
  Globe,
  ArrowRight,
  ClipboardList,
  MapPinned,
} from "lucide-react";
import { administrator } from "./access";
import { conditions, observationLabel } from "../../lib/water";
const tabs = {
  all: "Total submissions",
  pending: "Pending review",
  revisits: "Pending reinspections",
  suspected: "Suspected closures · pending",
  accepted: "Accepted",
  rejected: "Rejected",
  locations: "All locations",
  published: "Published",
  suspended: "Suspended",
  overdue: "Reinspection due",
  broken: "Broken",
  seasonal: "Seasonally unavailable",
};
const icons = {
  all: ClipboardList,
  pending: Clock3,
  revisits: CalendarClock,
  suspected: Snowflake,
  accepted: CheckCircle2,
  rejected: XCircle,
  locations: MapPinned,
  published: Globe,
  suspended: PauseCircle,
  overdue: CalendarClock,
  broken: Wrench,
  seasonal: Snowflake,
};
type Tab = keyof typeof tabs;
type Row = {
  managed: boolean;
  seasonal_basis?: string;
  revisit: boolean;
  nonpotable: boolean;
  potable_water_confirmed: boolean;
  id: string;
  name: string;
  address: string;
  kind: string;
  operational_status: keyof typeof conditions;
  status: string;
  due: string;
  created_at: string;
};
export default async function Dashboard({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string; page?: string }>;
}) {
  const { client } = await administrator();
  const q = await searchParams;
  const filter: Tab =
    typeof q.filter === "string" && Object.hasOwn(tabs, q.filter)
      ? (q.filter as Tab)
      : "pending";
  const page = /^[1-9]\d{0,5}$/.test(q.page ?? "") ? Number(q.page) : 1;
  const { data, error } = await client.rpc("admin_dashboard", {
    p_filter: filter,
    p_offset: (page - 1) * 20,
  });
  return (
    <>
      <div className="eyebrow">Administration</div>
      <h1>Water access overview</h1>
      <nav className="period">
        <a href="/admin/manage">Manage locations</a>
        <a href="/admin/manage?tab=users">Manage accounts</a>
      </nav>
      <a href="/admin/engagement">Reports, volunteers and schedule</a>
      {error || !data?.counts ? (
        <div className="board" role="alert">
          Dashboard unavailable. <a href="/admin">Try again</a>
        </div>
      ) : (
        <>
          {(
            [
              [
                "all",
                "pending",
                "revisits",
                "suspected",
                "accepted",
                "rejected",
              ],
              [
                "locations",
                "published",
                "suspended",
                "overdue",
                "broken",
                "seasonal",
              ],
            ] as Tab[][]
          ).map((group, i) => (
            <section key={i}>
              <h2>
                {i ? <MapPinned /> : <ClipboardList />}
                {i ? "Water locations" : "Inspections"}
              </h2>
              <div className={"admin-stats " + (i ? "sites" : "")}>
                {group.map((key) => {
                  const Icon = icons[key];
                  return (
                    <a
                      key={key}
                      href={"/admin?filter=" + key}
                      aria-current={key === filter ? "page" : undefined}
                    >
                      <Icon size={19} aria-hidden="true" />
                      <span>{data.counts[key]}</span>
                      {tabs[key]}
                    </a>
                  );
                })}
              </div>
            </section>
          ))}
          <section className="board">
            <div className="flex justify-between items-center gap-2">
              <h2>
                {tabs[filter]} · {data.counts[filter]}
              </h2>
              <a href={"?filter=" + filter + "&page=" + page}>Refresh</a>
            </div>
            {data.items.length === 0 ? (
              <p className="blank">No records in this view.</p>
            ) : (
              data.items.map((r: Row) => (
                <a
                  className="queue-row"
                  key={r.id}
                  href={
                    "/admin/" +
                    (r.managed ? "location" : "inspection") +
                    "/" +
                    r.id
                  }
                >
                  <div>
                    <b>{r.name}</b>
                    <small>{r.address}</small>
                  </div>
                  <div>
                    <span className="badge" data-status={r.status}>
                      {r.revisit ? "Reinspection" : r.kind} ·{" "}
                      {r.status === "pending" ? "Pending review" : r.status}
                    </span>
                    <small>
                      {r.managed
                        ? r.seasonal_basis === "suspected"
                          ? "Possible seasonal closure"
                          : conditions[r.operational_status]
                        : observationLabel(
                            r.operational_status,
                            r.seasonal_basis,
                          )}{" "}
                      ·{" "}
                      {r.nonpotable
                        ? "Do not drink"
                        : r.potable_water_confirmed
                          ? "Potable"
                          : "Potability unconfirmed"}
                    </small>
                  </div>
                  <div>
                    {r.managed ? "Due" : "Submitted"}{" "}
                    {new Date(
                      r.managed ? r.due : r.created_at,
                    ).toLocaleDateString("en-US", {
                      timeZone: "America/Chicago",
                    })}
                  </div>
                  <ArrowRight size={18} />
                </a>
              ))
            )}
            <nav className="mt-4">
              {page > 1 && (
                <a href={"?filter=" + filter + "&page=" + (page - 1)}>
                  Previous
                </a>
              )}
              {data.counts[filter] > page * 20 && (
                <a href={"?filter=" + filter + "&page=" + (page + 1)}>
                  Next page
                </a>
              )}
            </nav>
          </section>
        </>
      )}
    </>
  );
}
