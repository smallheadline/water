import { fieldSession } from "../../../lib/session";
import { redirect } from "next/navigation";
import { observationLabel } from "../../../lib/water";
export default async function History({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; page?: string; status?: string }>;
}) {
  const session = await fieldSession();
  if (!session) redirect("/login");
  const { saved, page, status } = await searchParams;
  const index = /^[1-9]\d{0,5}$/.test(page ?? "") ? Number(page) : 1;
  const offset = (index - 1) * 20;
  const labels = {
    pending: "Pending review",
    accepted: "Accepted",
    rejected: "Rejected",
  };
  const filter = status && Object.hasOwn(labels, status) ? status : "";
  const query = session.client
    .from("submissions")
    .select(
      "id,kind,name,address,created_at,status,operational_status,latitude,longitude,measured_latitude,measured_longitude,measured_accuracy_m,access_instructions,operating_hours,accessibility,inspection_notes,potable_water_confirmed,nonpotable,free_without_purchase,business_participation_confirmed,seasonal_basis,volunteer_feedback,reinspection_of",
    );
  if (filter) query.eq("status", filter);
  const { data, error } = await query
    .order("created_at", { ascending: false })
    .order("id")
    .range(offset, offset + 20);
  return (
    <div className="field" role="main">
      <div className="field-wrap">
        <a href="/volunteer">← Volunteer portal</a>
        <h1>My submissions</h1>
        <nav className="history-tabs" aria-label="Submission status">
          {Object.entries({ all: "All", ...labels }).map(([key, label]) => (
            <a
              key={key}
              aria-current={(filter || "all") === key ? "page" : undefined}
              href={key === "all" ? "/volunteer/submissions" : "?status=" + key}
            >
              {label}
            </a>
          ))}
        </nav>
        {saved === "yes" && data?.length ? (
          <p role="status">Inspection submitted for private review.</p>
        ) : null}
        {error ? (
          <p role="alert">Couldn’t load your inspections. Refresh to retry.</p>
        ) : !data.length ? (
          <p className="blank">No submissions on this page.</p>
        ) : (
          data.slice(0, 20).map((row) => (
            <details key={row.id}>
              <summary>
                <b>{row.name}</b> ·{" "}
                <span className="badge" data-status={row.status}>
                  {labels[row.status as keyof typeof labels]}
                </span>
                <small>
                  {row.reinspection_of ? "Reinspection · " : ""}
                  {row.kind} ·{" "}
                  {new Date(row.created_at).toLocaleString("en-US", {
                    timeZone: "America/Chicago",
                  })}{" "}
                  CT
                </small>
              </summary>
              {row.status === "rejected" ? (
                <div className="corrections">
                  <b>Reason and next steps</b>
                  <p>
                    {row.volunteer_feedback ||
                      "No volunteer feedback was recorded. Check with an administrator before returning."}
                  </p>
                  {!row.reinspection_of && (
                    <a href="/volunteer/collect">
                      Submit a corrected observation on site
                    </a>
                  )}
                  {row.reinspection_of && (
                    <a
                      href={
                        "/volunteer/collect?reinspect=" +
                        row.reinspection_of +
                        "&kind=" +
                        row.kind
                      }
                    >
                      Reinspect this location on site
                    </a>
                  )}
                </div>
              ) : (
                <p>
                  {row.status === "pending"
                    ? "Waiting for administrator review. Avoid duplicate submissions."
                    : "Accepted for the inspection record. Publication depends on current site status."}
                </p>
              )}
              <p>{row.address}</p>
              <p>
                {observationLabel(row.operational_status, row.seasonal_basis)} ·{" "}
                {row.access_instructions}
              </p>
              <p>Hours — {row.operating_hours}</p>
              <p>Accessibility — {row.accessibility}</p>
              <p>
                GPS — {row.measured_latitude}, {row.measured_longitude} (±
                {row.measured_accuracy_m} m)
              </p>
              <p>
                Pin — {row.latitude}, {row.longitude}
              </p>
              <p>
                Potable water —{" "}
                {row.nonpotable
                  ? "nonpotable · do not drink"
                  : row.potable_water_confirmed
                    ? "confirmed"
                    : "unconfirmed"}
              </p>
              <p>
                {row.kind === "fountain"
                  ? "Free public access"
                  : "Free water without purchase"}{" "}
                — {row.free_without_purchase ? "confirmed" : "unconfirmed"}
              </p>
              {row.business_participation_confirmed && (
                <p>Participation confirmed</p>
              )}
              <p>{row.inspection_notes}</p>
            </details>
          ))
        )}
        {index > 1 && (
          <a href={"?status=" + filter + "&page=" + (index - 1)}>
            Previous page
          </a>
        )}
        {data?.length > 20 && (
          <a href={"?status=" + filter + "&page=" + (index + 1)}>Next page</a>
        )}
        <a href="/volunteer/collect">New field inspection</a>
      </div>
    </div>
  );
}
