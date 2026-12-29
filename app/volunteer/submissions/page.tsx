import { fieldSession } from "../../../lib/session";
import { redirect } from "next/navigation";
import { conditions } from "../../../lib/water";
export default async function History({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; page?: string }>;
}) {
  const session = await fieldSession();
  if (!session) redirect("/login");
  const { saved, page } = await searchParams;
  const index = /^[1-9]\d{0,5}$/.test(page ?? "") ? Number(page) : 1;
  const offset = (index - 1) * 20;
  const { data, error } = await session.client
    .from("submissions")
    .select(
      "id,kind,name,address,created_at,status,operational_status,latitude,longitude,measured_latitude,measured_longitude,measured_accuracy_m,access_instructions,operating_hours,accessibility,inspection_notes,potable_water_confirmed,free_without_purchase,business_participation_confirmed",
    )
    .order("created_at", { ascending: false })
    .order("id")
    .range(offset, offset + 20);
  return (
    <div className="field" role="main">
      <div className="field-wrap">
        <a href="/volunteer">← Volunteer portal</a>
        <h1>My submissions</h1>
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
                  {row.status === "pending" ? "Pending review" : row.status}
                </span>
                <small>
                  {row.kind} ·{" "}
                  {new Date(row.created_at).toLocaleString("en-US", {
                    timeZone: "America/Chicago",
                  })}{" "}
                  CT
                </small>
              </summary>
              <p>{row.address}</p>
              <p>
                {conditions[row.operational_status]} · {row.access_instructions}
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
                {row.potable_water_confirmed ? "confirmed" : "unconfirmed"}
              </p>
              <p>
                Free without purchase —{" "}
                {row.free_without_purchase ? "confirmed" : "unconfirmed"}
              </p>
              {row.business_participation_confirmed && (
                <p>Participation confirmed</p>
              )}
              <p>{row.inspection_notes}</p>
            </details>
          ))
        )}
        {index > 1 && <a href={"?page=" + (index - 1)}>Previous page</a>}
        {data?.length > 20 && <a href={"?page=" + (index + 1)}>Next page</a>}
        <a href="/volunteer/collect">New field inspection</a>
      </div>
    </div>
  );
}
