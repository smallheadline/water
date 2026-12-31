"use client";
import dynamic from "next/dynamic";
import { LoadingWater } from "../ui";
import { useActionState, useMemo, useState, useEffect } from "react";
import {
  conditions,
  findingStatus,
  statuses,
  observationLabel,
} from "../../lib/water";
import { saveReview } from "./actions";
const PinMap = dynamic(() => import("../volunteer/collect/pin-map"), {
  ssr: false,
  loading: () => <LoadingWater>Loading map…</LoadingWater>,
});
type RecordData = {
  reinspection_of?: string;
  target?: {
    revision: number;
    days?: number;
    nonpotable?: boolean;
    status?: string;
    cutoff?: string;
  };
  seasonal_basis?: string;
  measured_at?: string;
  created_at: string;
  verified_at?: string;
  suspended_at?: string;
  overdue?: boolean;
  id: string;
  revision: number;
  status: string;
  name: string;
  address: string;
  access_instructions: string;
  operating_hours: string;
  accessibility: string;
  operational_status: keyof typeof conditions;
  reinspection_interval_days: number;
  latitude: number;
  longitude: number;
  measured_latitude: number;
  measured_longitude: number;
  measured_accuracy_m: number;
  kind: string;
  photo_count: number;
  nonpotable: boolean;
  seasonal_confirmed?: boolean;
  potable_water_confirmed: boolean;
  free_without_purchase: boolean;
  business_participation_confirmed: boolean;
};
export default function Review({
  managed,
  record: r,
}: {
  managed: boolean;
  record: RecordData;
}) {
  const business = r.kind === "business";
  const measured = Date.parse(r.measured_at ?? "");
  const reasons = [
    !r.measured_accuracy_m ||
    r.latitude == null ||
    r.longitude == null ||
    r.measured_latitude == null ||
    r.measured_longitude == null
      ? "A complete GPS measurement and pin are required."
      : null,
    !Number.isFinite(measured) ||
    measured > Date.now() + 300000 ||
    measured <= Date.now() - (r.target?.days ?? 90) * 86400000
      ? "The field measurement is missing, expired or future dated."
      : null,
    r.reinspection_of &&
    (!r.target?.revision ||
      (r.target.cutoff &&
        Math.min(measured, Date.parse(r.created_at)) <=
          Date.parse(r.target.cutoff)))
      ? "A newer visit to the current location is required."
      : null,
    business && !r.business_participation_confirmed
      ? "The business did not confirm participation."
      : null,
    business && !r.free_without_purchase
      ? "Free water without purchase is unconfirmed."
      : null,
    business && !r.potable_water_confirmed
      ? "Business drinking water must be confirmed potable."
      : null,
    business && r.reinspection_of && r.operational_status === "unknown"
      ? "Business reinspections require a known operating status."
      : null,
    !business && !r.photo_count
      ? "A fresh fountain photograph is required."
      : null,
  ].filter(Boolean);
  const blocked = reasons.length > 0;
  const approve = r.reinspection_of ? "reinspect" : "approve";
  const choices = managed
    ? {
        edit: "Save changes",
        ...(r.status === "suspended"
          ? { restore: "Restore publication" }
          : { suspend: "Suspend publication" }),
      }
    : {
        [approve]: r.reinspection_of
          ? "Accept reinspection"
          : "Approve and publish",
        reject: "Reject inspection",
      };
  const [mode, setMode] = useState(
    managed ? "edit" : blocked ? "reject" : approve,
  );
  const [message, action, pending] = useActionState(saveReview, "");
  const [loaded, setLoaded] = useState<number[]>([]);
  // Start private image requests only once their event handlers can run.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const [unavailable, setUnavailable] = useState(false);
  const [photoAttempt, retryPhotos] = useState(0);
  const waiting = mode === approve && loaded.length !== r.photo_count;
  const initial = useMemo(
    () => ({ latitude: r.latitude, longitude: r.longitude }),
    [r.latitude, r.longitude],
  );
  const raw = useMemo(
    () =>
      !managed && r.measured_accuracy_m
        ? { latitude: r.measured_latitude, longitude: r.measured_longitude }
        : undefined,
    [managed, r.measured_accuracy_m, r.measured_latitude, r.measured_longitude],
  );
  const [pin, setPin] = useState(initial);
  const [reset, restart] = useState(0);
  const editable = managed || r.status === "pending";
  const confirm = editable && mode === approve;
  const [operation, setOperation] = useState(r.operational_status);
  const [season, setSeason] = useState(managed && !!r.seasonal_confirmed);
  const [potability, setPotability] = useState("");
  const [expanded, expand] = useState<number>();
  const [override, setOverride] = useState(false);
  const [days, setDays] = useState(r.reinspection_interval_days);
  const [accessChecked, checkAccess] = useState(false);
  const [source, setSource] = useState("");
  const [accessEvidence, setAccessEvidence] = useState("");
  const restoreBlocked =
    mode === "restore" &&
    (r.overdue ||
      !(Date.parse(r.verified_at ?? "") > Date.parse(r.suspended_at ?? "")));
  const seasonal = operation === "seasonal_unavailable";
  const unsafe =
    r.nonpotable ||
    potability === "nonpotable" ||
    (!!r.target?.nonpotable && !r.potable_water_confirmed);
  const expired =
    managed &&
    (r.overdue ||
      Date.parse(r.verified_at ?? "") + days * 86400000 <= Date.now());
  const preview =
    expired ||
    (confirm &&
      !r.free_without_purchase &&
      !(accessChecked && accessEvidence.trim()))
      ? "unconfirmed"
      : findingStatus(
          operation,
          r.potable_water_confirmed,
          season && (!!r.seasonal_confirmed || !!source.trim()),
          unsafe,
        );
  const manual =
    mode === "reinspect" ||
    (r.kind === "fountain" &&
      (r.measured_accuracy_m > 5 ||
        Math.abs(pin.latitude - r.measured_latitude) > 0.000000005 ||
        Math.abs(pin.longitude - r.measured_longitude) > 0.000000005));
  return (
    <section className="board">
      <h2>
        {managed
          ? "Manage location"
          : editable
            ? "Administrator review"
            : "Inspection record"}
      </h2>
      {!managed && (
        <div className="mb-5">
          <h3>Private evidence · {r.photo_count}</h3>
          {r.photo_count === 0 ? (
            <p>No photos attached.</p>
          ) : (
            mounted &&
            Array.from({ length: r.photo_count }, (_, i) => (
              <button
                className="photo-zoom"
                key={photoAttempt + "-" + i}
                type="button"
                aria-expanded={expanded === i}
                onClick={() => expand(expanded === i ? undefined : i)}
              >
                <img
                  className="w-full object-contain"
                  src={"/api/admin/evidence/" + r.id + "/" + (i + 1)}
                  alt={"Inspection photograph " + (i + 1)}
                  referrerPolicy="no-referrer"
                  onLoad={() =>
                    setLoaded((ids) => (ids.includes(i) ? ids : [...ids, i]))
                  }
                  onError={() => setUnavailable(true)}
                />
                <span>
                  {expanded === i ? "Reduce" : "Enlarge"} photo {i + 1}
                </span>
              </button>
            ))
          )}
          {unavailable ? (
            <p role="alert">
              Evidence unavailable. Check your connection.{" "}
              <button
                type="button"
                className="about"
                onClick={() => {
                  setLoaded([]);
                  setUnavailable(false);
                  retryPhotos((n) => n + 1);
                }}
              >
                Retry evidence
              </button>
            </p>
          ) : (
            waiting && <LoadingWater>Loading evidence…</LoadingWater>
          )}
        </div>
      )}
      <form
        className="review-form"
        action={action}
        onReset={(e) => e.preventDefault()}
      >
        <input type="hidden" name="id" value={r.id} />
        <input
          type="hidden"
          name="revision"
          value={r.target?.revision || r.revision || 0}
        />
        {editable && (
          <label>
            Action
            <select
              disabled={pending}
              name="action"
              value={mode}
              onChange={(e) => {
                setMode(e.target.value);
                setDays(r.reinspection_interval_days);
                checkAccess(false);
                setAccessEvidence("");
                setSource("");
                setOperation(r.operational_status);
                setPotability("");
                setSeason(managed && !!r.seasonal_confirmed);
                setOverride(false);
                setPin(initial);
                restart(reset + 1);
              }}
            >
              {Object.entries(choices).map(([code, label]) => (
                <option
                  value={code}
                  key={code}
                  disabled={blocked && code === approve}
                >
                  {label}
                </option>
              ))}
            </select>
          </label>
        )}
        {blocked && !managed && editable && (
          <div className="admin-alert">
            <b>Cannot publish</b>
            <ul>
              {reasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          </div>
        )}
        {(!managed || confirm) && r.latitude != null && (
          <>
            {" "}
            <h3>Location and GPS</h3>
            <p>
              {raw
                ? "Orange marks measured GPS. Gray marks the submitted pin. "
                : ""}
              Blue marks the {confirm ? "proposed" : "submitted"} position. Pins
              can overlap.
            </p>
            <PinMap
              key={reset}
              initial={initial}
              measured={raw}
              readOnly={!confirm}
              onMove={setPin}
            />
            {confirm && (
              <>
                <p>
                  Drag the blue pin, tap the map or use the pin’s arrow keys.
                  Confirm the precise position independently.
                </p>
                <b aria-live="polite">
                  {pin.latitude.toFixed(8)}, {pin.longitude.toFixed(8)}
                </b>
                <input
                  name="latitude"
                  type="hidden"
                  value={pin.latitude.toFixed(8)}
                />
                <input
                  name="longitude"
                  type="hidden"
                  value={pin.longitude.toFixed(8)}
                />
                <button
                  type="button"
                  className="about"
                  onClick={() => {
                    setPin(initial);
                    restart(reset + 1);
                  }}
                >
                  Reset position
                </button>
                <label>
                  Position verification method
                  {manual ? " (required)" : " (optional)"}
                  <textarea
                    name="method"
                    maxLength={3000}
                    required={manual}
                    placeholder="Describe how you confirmed the exact point."
                  />
                </label>
              </>
            )}
          </>
        )}
        {editable && (
          <>
            {mode === "edit" && (
              <>
                <h3>Public location and access</h3>
                <p>
                  For names and addresses, only capitalization and spacing
                  corrections are allowed. Other changes require a new field
                  reinspection.
                </p>
                <p>
                  These details appear on the public map. Keep reviewer names,
                  evidence references and private notes out of these fields.
                </p>
                {(
                  [
                    "name",
                    "address",
                    "access_instructions",
                    "operating_hours",
                    "accessibility",
                  ] as const
                ).map((key) => (
                  <label key={key} className="capitalize">
                    {key.replaceAll("_", " ")}
                    <textarea
                      className="normal-case"
                      name={key}
                      maxLength={3000}
                      required
                      defaultValue={r[key] || ""}
                    />
                  </label>
                ))}
                <h3>Condition and schedule</h3>
                <small>
                  Renewed operation and expired deadlines require a new
                  inspection.
                </small>
                <label>
                  Operating status
                  <select
                    name="operational_status"
                    value={operation}
                    onChange={(e) => {
                      setOperation(e.target.value as typeof operation);
                      setSeason(false);
                    }}
                  >
                    {Object.entries(conditions).map(([key, label]) => (
                      <option
                        key={key}
                        value={key}
                        disabled={
                          key === "working" &&
                          r.operational_status !== "working"
                        }
                      >
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Reinspection interval in days
                  <input
                    type="number"
                    name="days"
                    onChange={(e) => setDays(Number(e.target.value))}
                    required
                    defaultValue={r.reinspection_interval_days}
                    min={1}
                    max={r.overdue ? r.reinspection_interval_days : 90}
                  />
                </label>
              </>
            )}
            {mode === "restore" && (
              <p role={restoreBlocked ? "alert" : undefined}>
                A current field reinspection accepted after suspension is
                required. Restoration does not renew verification.
                {restoreBlocked &&
                  " Complete that visit before restoring publication."}
              </p>
            )}
            {(confirm || mode === "restore") && (
              <label>
                Geographic review of the final position
                <textarea
                  name="geography"
                  maxLength={3000}
                  required
                  placeholder="Document the sources and findings confirming Fort Smith service area eligibility."
                />
              </label>
            )}
            {confirm && (
              <>
                <h3>Condition</h3>
                <p>
                  Volunteer observation ·{" "}
                  {observationLabel(r.operational_status, r.seasonal_basis)}
                </p>
              </>
            )}
            {mode === "reinspect" && (
              <>
                <label>
                  Match the operating observation from this visit
                  <select required name="operational_status" defaultValue="">
                    <option value="" disabled>
                      Select the field observation
                    </option>
                    {Object.entries(conditions).map(([value, label]) => (
                      <option key={value} value={value}>
                        {value === "seasonal_unavailable"
                          ? observationLabel(value, r.seasonal_basis)
                          : label}
                      </option>
                    ))}
                  </select>
                </label>
                {r.potable_water_confirmed && (
                  <label className="attest">
                    <input type="checkbox" required name="potable" />
                    Potable water reconfirmed on this visit
                  </label>
                )}
                {r.free_without_purchase && (
                  <label className="attest">
                    <input type="checkbox" required name="free" />
                    {r.kind === "fountain"
                      ? "Free public access to the fountain reconfirmed"
                      : "Free water without purchase reconfirmed"}
                  </label>
                )}
                {r.kind === "business" ? (
                  <label className="attest">
                    <input type="checkbox" required name="participation" />
                    Business participation reconfirmed
                  </label>
                ) : (
                  <label className="attest">
                    <input type="checkbox" required name="fresh_photo" />I
                    checked that the fountain photos were taken during this
                    visit.
                  </label>
                )}
              </>
            )}
            {confirm && !r.potable_water_confirmed && (
              <label>
                Drinking water finding
                <select
                  required
                  name="potability"
                  value={potability}
                  onChange={(e) => setPotability(e.target.value)}
                >
                  <option value="" disabled>
                    Review the evidence
                  </option>
                  {!r.nonpotable && (
                    <option value="unknown">Potability unconfirmed</option>
                  )}
                  <option value="nonpotable">Nonpotable · Do not drink</option>
                </select>
                This site cannot be recommended for drinking.
              </label>
            )}
            {(confirm || mode === "edit") && seasonal && (
              <>
                <label className="attest">
                  <input
                    type="checkbox"
                    name="seasonal_confirmed"
                    checked={season}
                    onChange={(e) => setSeason(e.target.checked)}
                  />
                  I verified a seasonal closure from a notice, schedule or
                  operator.
                </label>
                {season ? (
                  managed && r.seasonal_confirmed ? (
                    <small>Previously confirmed closure retained.</small>
                  ) : (
                    <label>
                      Source confirming closure
                      <textarea
                        name="seasonal_evidence"
                        value={source}
                        onChange={(e) => setSource(e.target.value)}
                        required
                        maxLength={750}
                      />
                    </label>
                  )
                ) : (
                  <p>
                    Suspected only. An intact fixture with no flow in cold
                    weather is insufficient to confirm a closure.
                  </p>
                )}
              </>
            )}
            {confirm && (
              <>
                <h3>Access</h3>
                <p>
                  {r.free_without_purchase
                    ? business
                      ? "Free water without purchase confirmed."
                      : "Free public access confirmed."
                    : "Free access needs an independent check."}
                </p>
              </>
            )}
            {confirm && r.kind === "fountain" && !r.free_without_purchase && (
              <>
                <p>
                  The original free-water box was unchecked. Leave this pending
                  or reject it if public access is uncertain or requires
                  payment.
                </p>
                <label className="attest">
                  <input
                    type="checkbox"
                    required
                    name="public_access"
                    checked={accessChecked}
                    onChange={(e) => checkAccess(e.target.checked)}
                  />
                  I independently verified that anyone can reach the fountain
                  without a fee or purchase.
                </label>
                <label>
                  Evidence of free public access
                  <textarea
                    name="access_evidence"
                    value={accessEvidence}
                    onChange={(e) => setAccessEvidence(e.target.value)}
                    maxLength={3000}
                    required
                    placeholder="Document the evidence for access separately from water flow and potability."
                  />
                </label>
              </>
            )}

            <h3>Publication decision</h3>
            {(confirm ||
              mode === "edit" ||
              (mode === "restore" && !restoreBlocked)) && (
              <div className="classification-preview" aria-live="polite">
                <b>
                  {(r.status === "suspended" && mode !== "restore") ||
                  r.target?.status === "suspended"
                    ? "Remains suspended"
                    : "Public preview"}{" "}
                  · {statuses[preview][0]}
                </b>
                {expired && (
                  <p>Reinspection due. Editing the record does not renew it.</p>
                )}
                {seasonal &&
                  (!season || (!r.seasonal_confirmed && !source.trim())) && (
                    <p>Possible seasonal closure · Unconfirmed</p>
                  )}
                {unsafe && <p>Nonpotable · Do not drink</p>}
                {preview !== "available" && (
                  <p>Excluded from drinking water recommendations.</p>
                )}
                {confirm && (
                  <small>
                    After successful review of the evidence, access and service
                    area.
                  </small>
                )}
              </div>
            )}
            {mode === "reject" && (
              <label>
                Reason and corrections for the volunteer
                <textarea
                  name="feedback"
                  required
                  maxLength={1500}
                  placeholder="Explain what prevented acceptance and what to check on a new visit."
                />
                <small>
                  Visible to this volunteer. Keep names, private notes and
                  evidence links out.
                </small>
              </label>
            )}
            {(mode === "reject" || mode === "suspend") && (
              <label className="attest">
                <input name="intent" type="checkbox" required />
                {mode === "reject"
                  ? "Reject this inspection without publishing or awarding credit."
                  : "Remove this location from public listings. Restoration requires a new verified visit."}
              </label>
            )}
            {confirm && (
              <label className="attest">
                <input type="checkbox" required name="confirmed" />I verified
                the precise site position, applicable field or business evidence
                and the findings above. This is a genuine, distinct visit with
                free public access.
              </label>
            )}
            {confirm && !r.reinspection_of && (
              <details>
                <summary>Override a suspected duplicate</summary>
                <p>
                  Compare nearby locations before proceeding. Never use this for
                  a repeat visit. Overrides are permanently recorded.
                </p>
                <label className="attest">
                  <input
                    type="checkbox"
                    name="distinct_site"
                    checked={override}
                    onChange={(e) => setOverride(e.target.checked)}
                  />
                  I verified this is a separate physical water source.
                </label>
                {override && (
                  <label>
                    Required justification for an override
                    <textarea
                      name="distinct_reason"
                      required
                      maxLength={3000}
                      placeholder="Describe the distinct fixtures and how you identified each one."
                    />
                  </label>
                )}
              </details>
            )}
            {confirm && r.reinspection_of && (
              <label className="attest">
                <input type="checkbox" name="material" />
                Material field change or post-suspension verification. Document
                the change below. No repeat credit within 21 days.
              </label>
            )}
            <label>
              Private explanation for this action
              <textarea
                name="notes"
                maxLength={seasonal && season ? 2150 : 3000}
                required
              />
            </label>
            {message && <p role="alert">{message}</p>}
            <button
              className={
                "save " +
                (["suspend", "reject"].includes(mode) ? "caution" : "")
              }
              disabled={
                pending ||
                waiting ||
                restoreBlocked ||
                (mode === approve && unavailable)
              }
            >
              {pending ? (
                <LoadingWater inline>Saving…</LoadingWater>
              ) : (
                choices[mode]
              )}
            </button>
          </>
        )}
      </form>
    </section>
  );
}
