"use client";
import dynamic from "next/dynamic";
import { LoadingWater } from "../ui";
import { useActionState, useMemo, useState, useEffect } from "react";
import { conditions } from "../../lib/water";
import { saveReview } from "./actions";
const PinMap = dynamic(() => import("../volunteer/collect/pin-map"), {
  ssr: false,
  loading: () => <LoadingWater>Loading map…</LoadingWater>,
});
type RecordData = {
  reinspection_of?: string;
  target?: { revision: number };
  id: string;
  revision: number;
  status: string;
  name: string;
  address: string;
  access_instructions: string;
  operating_hours: string;
  accessibility: string;
  operational_status: string;
  reinspection_interval_days: number;
  latitude: number;
  longitude: number;
  measured_latitude: number;
  measured_longitude: number;
  measured_accuracy_m: number;
  kind: string;
  photo_count: number;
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
  const blocked =
    (r.reinspection_of && r.operational_status === "unknown") ||
    !r.potable_water_confirmed ||
    !r.free_without_purchase ||
    (r.kind === "business"
      ? !r.business_participation_confirmed
      : !r.photo_count) ||
    !r.measured_accuracy_m;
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
            ? "Review inspection"
            : "Inspection position"}
      </h2>
      {!managed && (
        <div className="mb-5">
          <b>Private evidence · {r.photo_count}</b>
          {r.photo_count === 0 ? (
            <p>No photos attached.</p>
          ) : (
            mounted &&
            Array.from({ length: r.photo_count }, (_, i) => (
              <img
                key={i}
                className="rounded-xl my-3 w-full"
                src={"/api/admin/evidence/" + r.id + "/" + (i + 1)}
                alt={"Inspection photograph " + (i + 1)}
                referrerPolicy="no-referrer"
                onLoad={() =>
                  setLoaded((ids) => (ids.includes(i) ? ids : [...ids, i]))
                }
                onError={() => setUnavailable(true)}
              />
            ))
          )}
          {unavailable ? (
            <p role="alert">
              Evidence unavailable. Check access and reload before approval.
            </p>
          ) : (
            waiting && <LoadingWater>Loading evidence…</LoadingWater>
          )}
        </div>
      )}
      <form className="review-form" action={action}>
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
          <p className="admin-alert">
            Check GPS, free water, potability, participation and photographic
            evidence. Reinspections also need an observed operating status.
            Approval is disabled.
          </p>
        )}
        {(!managed || confirm) && r.latitude != null && (
          <>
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
                <label>
                  Operating status
                  <select
                    name="operational_status"
                    defaultValue={r.operational_status}
                  >
                    {Object.entries(conditions).map(([key, label]) => (
                      <option key={key} value={key}>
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
                    required
                    defaultValue={r.reinspection_interval_days}
                    min={1}
                    max={90}
                  />
                </label>
              </>
            )}
            {mode === "restore" && (
              <p>
                A current field reinspection accepted after suspension is
                required. Restoration does not renew verification.
              </p>
            )}
            {mode === "reinspect" && (
              <>
                <label>
                  Confirm the observed operating status
                  <select required name="operational_status" defaultValue="">
                    <option value="">Select the field observation</option>
                    {Object.entries(conditions).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="attest">
                  <input type="checkbox" required name="potable" />
                  Potable water reconfirmed on this visit
                </label>
                <label className="attest">
                  <input type="checkbox" required name="free" />
                  Free access without purchase reconfirmed
                </label>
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
              <label className="attest">
                <input type="checkbox" required name="confirmed" />I verified
                the precise site position, applicable field or business
                evidence, potability and free access without a purchase. This is
                a genuine visit, not a duplicate or test.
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
                  <input type="checkbox" name="distinct_site" />I verified this
                  is a separate physical water source.
                </label>
                <label>
                  Required justification for an override
                  <textarea
                    name="distinct_reason"
                    maxLength={3000}
                    placeholder="Describe the distinct fixtures and how you identified each one."
                  />
                </label>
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
              <textarea name="notes" maxLength={3000} required />
            </label>
            {message && <p role="alert">{message}</p>}
            <button
              className={
                "save " +
                (["suspend", "reject"].includes(mode) ? "caution" : "")
              }
              disabled={pending || waiting || (mode === approve && unavailable)}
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
