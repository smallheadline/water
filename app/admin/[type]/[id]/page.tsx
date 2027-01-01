import { notFound } from "next/navigation";
import { z } from "zod";
import { administrator } from "../../access";
import Review from "../../review";
import { conditions, observationLabel } from "../../../../lib/water";
function date(value: string) {
  return value
    ? new Date(value).toLocaleString("en-US", {
        timeZone: "America/Chicago",
        dateStyle: "medium",
        timeStyle: "short",
      }) + " CT"
    : "Not recorded";
}
const confirmation = (value: boolean) => (value ? "Confirmed" : "Unconfirmed");
type Event = {
  inspection?: string;
  at: string;
  actor: string;
  action: string;
  notes: string;
  geography: string;
  method: string;
  status: string;
  nonpotable?: boolean;
  seasonal_confirmed?: boolean;
  potable_water_confirmed?: boolean;
  operational_status: keyof typeof conditions;
  latitude: number;
  longitude: number;
  verified_at: string;
};
export default async function Detail({
  params,
  searchParams,
}: {
  params: Promise<{ type: string; id: string }>;
  searchParams: Promise<{ done?: string }>;
}) {
  const session = await administrator();
  const { type, id } = await params;
  if (
    !z.uuid().safeParse(id).success ||
    !["inspection", "location"].includes(type)
  )
    notFound();
  const managed = type === "location";
  const { data: r, error } = await session.client.rpc("admin_detail", {
    p_id: id,
    p_managed: managed,
  });
  if (error)
    return (
      <p role="alert">
        Record unavailable. <a href="/admin">Return to dashboard</a>
      </p>
    );
  if (!r) notFound();
  const { done } = await searchParams;
  const facts = [
    ["Address", r.address],
    ["Access", r.access_instructions],
    ["Hours", r.operating_hours],
    ["Accessibility", r.accessibility],
    [
      "Operating status",
      managed &&
      r.operational_status === "seasonal_unavailable" &&
      !r.seasonal_confirmed
        ? "Seasonal closure unconfirmed"
        : managed
          ? conditions[r.operational_status]
          : observationLabel(r.operational_status, r.seasonal_basis),
    ],
    [
      "Potable water",
      r.nonpotable
        ? "Nonpotable · Do not drink"
        : confirmation(r.potable_water_confirmed),
    ],
    [
      r.kind === "fountain"
        ? managed
          ? "Free public access"
          : "Volunteer free-access confirmation"
        : "Free water without purchase",
      confirmation(r.free_without_purchase),
    ],
    ...(r.public_access_review
      ? [["Reviewer evidence of free public access", r.public_access_review]]
      : []),
    ...(managed
      ? [
          ["Current pin", r.latitude + ", " + r.longitude],
          ["Original GPS accuracy", "±" + r.gps_accuracy_m + " m"],
          ["Verified", date(r.verified_at)],
          ["Verified by", r.verified_by],
          ["Reinspection due", date(r.due)],
          ["Position confirmation", r.position_confirmation_method],
        ]
      : [
          ["Submitted by", r.submitted_by],
          ["Submitted", date(r.created_at)],
          ["Measured", date(r.measured_at)],
          [
            "Original GPS",
            r.measured_latitude +
              ", " +
              r.measured_longitude +
              " (±" +
              r.measured_accuracy_m +
              " m)",
          ],
          ["Volunteer pin", r.latitude + ", " + r.longitude],
          ["Inspection notes", r.inspection_notes],
          ...(r.kind === "business"
            ? [
                [
                  "Business participation",
                  confirmation(r.business_participation_confirmed),
                ],
              ]
            : []),
          ...(r.reviewed_at
            ? [
                ["Reviewer", r.reviewed_by],
                ["Decision date", date(r.reviewed_at)],
                ["Private decision notes", r.review_notes],
                ...(r.volunteer_feedback
                  ? [["Sent to volunteer", r.volunteer_feedback]]
                  : []),
              ]
            : []),
        ]),
    ["Geographic review", r.geographic_review],
    [
      "Initial area screen",
      {
        unconfigured: "No bounds configured",
        inside_screen: "Inside screening area",
        outside_screen: "Outside screening area",
      }[r.screen],
    ],
  ];
  return (
    <>
      <a href="/admin">← Dashboard</a>
      <div className="eyebrow">
        {r.kind} · {managed && r.is_public ? "Published" : r.status}
      </div>
      <h1>{r.name}</h1>
      {!managed && r.status === "pending" && r.nearby_blocks?.length > 0 && (
        <section className="board" role="alert">
          <h2>Blocked site nearby</h2>
          <p>
            Compare the measured position, pin and site evidence before
            approval. A nearby fixture may be a different source.
          </p>
          <ul>
            {r.nearby_blocks.map(
              (b: {
                id: string;
                name: string;
                address: string;
                metres: number;
              }) => (
                <li key={b.id}>
                  <a href={"/admin/location/" + b.id}>{b.name}</a> · {b.address}{" "}
                  · about {b.metres} m away
                </li>
              ),
            )}
          </ul>
        </section>
      )}
      {done && (
        <p role="status" className="admin-alert">
          Saved · Current status {r.status}
        </p>
      )}
      {r.overdue && (
        <p className="admin-alert">
          Reinspection due. The last reported operating condition remains on
          record.
        </p>
      )}
      <div className="review-grid">
        <div className="space-y-4">
          <section className="board">
            <h2>{managed ? "Location details" : "Volunteer observations"}</h2>
            {managed && (
              <a
                href={
                  "/volunteer/collect?reinspect=" + r.id + "&kind=" + r.kind
                }
              >
                Start a new field reinspection →
              </a>
            )}
            {r.target && (
              <p className="admin-alert">
                Reinspection of{" "}
                <a href={"/admin/location/" + r.reinspection_of}>
                  {r.target.name} · {r.target.address}
                </a>{" "}
                ({r.target.status}). Check any identity and address changes.
                Acceptance replaces the location details and retains its
                publication status.
              </p>
            )}
            <dl>
              {facts.map(([key, value]) => (
                <div key={key}>
                  <dt>{key}</dt>
                  <dd>{value || "—"}</dd>
                </div>
              ))}
            </dl>
            {r.source_inspection && (
              <a href={"/admin/inspection/" + r.source_inspection}>
                Original inspection and evidence →
              </a>
            )}
            {r.location_id && (
              <a href={"/admin/location/" + r.location_id}>Manage location →</a>
            )}
          </section>
        </div>
        <Review
          key={id + "-" + r.status + "-" + r.revision}
          managed={managed}
          record={r}
        />
      </div>
      {managed && (
        <section className="board">
          <h2>Verification history</h2>
          {r.history.map((event: Event, i: number) => (
            <details key={i}>
              <summary>
                {date(event.at)} ·{" "}
                {event.action?.replaceAll("_", " ") || "Snapshot"} ·{" "}
                {event.status}
              </summary>
              <p>{event.notes}</p>
              {event.inspection && (
                <a href={"/admin/inspection/" + event.inspection}>
                  Inspection and evidence
                </a>
              )}
              <small>Reviewer · {event.actor || "Not recorded"}</small>
              <p>
                {event.operational_status === "seasonal_unavailable" &&
                !event.seasonal_confirmed
                  ? "Seasonal closure unconfirmed"
                  : conditions[event.operational_status]}{" "}
                ·{" "}
                {event.nonpotable
                  ? "Do not drink"
                  : event.potable_water_confirmed
                    ? "Potable"
                    : "Potability unconfirmed"}{" "}
                · {event.latitude}, {event.longitude}
              </p>
              <p>{event.geography}</p>
              <p>{event.method}</p>
              <small>Verified · {date(event.verified_at)}</small>
            </details>
          ))}
        </section>
      )}
    </>
  );
}
