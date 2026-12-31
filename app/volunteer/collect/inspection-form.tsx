"use client";
import { LoadingWater } from "../../ui";
import dynamic from "next/dynamic";
import { useState, useEffect, type FormEvent } from "react";
import { LocateFixed, Camera, Trash2 } from "lucide-react";
import { conditions } from "../../../lib/water";
import {
  maxSource,
  measurement,
  inspection,
  type Pin,
  type Measurement,
} from "../../../lib/inspection";
const PinMap = dynamic(() => import("./pin-map"), {
  ssr: false,
  loading: () => <LoadingWater>Loading map…</LoadingWater>,
});
type Photo = { file: File; id?: string };
function Preview({ file }: { file: File }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const source = URL.createObjectURL(file);
    setUrl(source);
    return () => URL.revokeObjectURL(source);
  }, [file]);
  return url ? (
    <img
      src={url}
      className="size-24 rounded object-contain"
      alt="Selected inspection photo"
    />
  ) : null;
}
function upload(user: string, file: File, progress: (value: number) => void) {
  return new Promise<string>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/field/photo");
    xhr.timeout = 90000;
    xhr.responseType = "json";
    xhr.setRequestHeader("X-Field-Request", "inspection");
    xhr.setRequestHeader("X-Field-User", user);
    xhr.setRequestHeader("Content-Type", file.type);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) progress(Math.round((100 * e.loaded) / e.total));
    };
    xhr.onload = () =>
      xhr.status === 200 && xhr.response?.id
        ? resolve(xhr.response.id)
        : reject(
            Error(
              xhr.response?.error ||
                "Upload failed. Check file size and retry.",
            ),
          );
    xhr.onerror = xhr.ontimeout = () =>
      reject(Error("Connection lost. Retry the photo upload."));
    xhr.send(file);
  });
}
export default function InspectionForm({
  user,
  target,
  targetKind,
  identity,
}: {
  user: string;
  target?: string;
  targetKind?: string;
  identity?: { name: string; address: string };
}) {
  const [kind, setKind] = useState(target ? (targetKind ?? "") : "");
  const [values, setValues] = useState<Record<string, string>>(identity ?? {});
  const [attempted, setAttempted] = useState(false);
  const [touched, touch] = useState<Record<string, boolean>>({});
  const status = values.operational_status;
  const seasonal = status === "suspected" || status === "seasonal_unavailable";
  const evidence = seasonal || status === "broken";
  function bind(name: string) {
    return {
      name,
      value: values[name] ?? "",
      onBlur: () => touch((old) => ({ ...old, [name]: true })),
      onChange: (
        event: React.ChangeEvent<
          HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
        >,
      ) => {
        const value = event.target.value;
        setValues((old) => ({ ...old, [name]: value }));
        setError("");
      },
    };
  }
  function missing(name: string, message: string) {
    return (attempted || touched[name]) && !values[name]?.trim() ? (
      <small className="field-error" role="alert">
        {message}
      </small>
    ) : null;
  }
  const [gps, setGps] = useState<Measurement>();
  const [initial, setInitial] = useState<Pin>();
  const [pin, setPin] = useState<Pin>();
  const [locating, setLocating] = useState(false);
  const [gpsError, setGpsError] = useState("");
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [photoError, setPhotoError] = useState("");
  const [error, setError] = useState("");
  const [percent, setPercent] = useState<number>();
  const [progress, setProgress] = useState("");
  const [id, setId] = useState("");
  const complete = (...names: string[]) =>
    names.every((name) => !!values[name]?.trim());
  const sections = [
    !!kind &&
      complete("name", "address") &&
      (kind !== "business" || !!values.participation),
    !!gps && !!pin,
    kind === "business" || photos.length > 0,
    complete("operational_status", "potable_water_confirmed") &&
      (!evidence || complete("inspection_notes")),
    complete(
      "free_without_purchase",
      "access_instructions",
      "operating_hours",
      "accessibility",
    ),
  ];
  const count = sections.filter(Boolean).length;
  function reset(reading: Measurement) {
    const point = {
      latitude: reading.measured_latitude,
      longitude: reading.measured_longitude,
    };
    setInitial(point);
    setPin(point);
  }
  function capture() {
    if (!navigator.geolocation || !window.isSecureContext)
      return setGpsError("Open over trusted HTTPS to use GPS.");
    setError("");
    setLocating(true);
    setGpsError("");
    navigator.geolocation.getCurrentPosition(
      ({ coords, timestamp }) => {
        setLocating(false);
        const result = measurement.safeParse({
          measured_latitude: coords.latitude,
          measured_longitude: coords.longitude,
          measured_accuracy_m: coords.accuracy,
          measured_at: new Date(timestamp).toISOString(),
        });
        if (!result.success)
          return setGpsError("Invalid reading. Please measure again.");
        setGps(result.data);
        reset(result.data);
      },
      () => {
        setLocating(false);
        setGpsError(
          "No new GPS reading. Check location permission and try again.",
        );
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 },
    );
  }
  function add(input: HTMLInputElement) {
    const files = Array.from(input.files ?? []);
    input.value = "";
    if (files.length + photos.length > 3)
      return setPhotoError("Choose up to three images in total.");
    if (
      files.some(
        (file) =>
          !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
          !file.size ||
          file.size > maxSource,
      )
    )
      return setPhotoError("Choose JPEG, PNG or WebP up to 12 MB each.");
    setError("");
    setPhotoError("");
    setPhotos([...photos, ...files.map((file) => ({ file }))]);
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (progress || locating) return;
    setError("");
    setAttempted(true);
    if (!sections[0] || !sections[3] || !sections[4]) {
      const field = Array.from(
        event.currentTarget.querySelectorAll<HTMLInputElement>(
          "input[required],select[required],textarea[required]",
        ),
      ).find((el) => !el.value.trim() || !el.validity.valid);
      field?.focus();
      return setError("Complete the highlighted fields before submitting.");
    }
    if (!gps || !pin) {
      event.currentTarget
        .querySelector<HTMLButtonElement>("#capture-reading")
        ?.focus();
      return setError("Capture a GPS reading first.");
    }
    if (kind === "fountain" && !photos.length) {
      event.currentTarget
        .querySelector<HTMLInputElement>("input[type=file]")
        ?.focus();
      return setError("Add a photograph of the fountain.");
    }
    const form = new FormData(event.currentTarget);
    const requestId = id || crypto.randomUUID();
    setId(requestId);
    const fields = {
      ...Object.fromEntries(form),
      ...gps,
      ...pin,
      id: requestId,
      ...(target ? { reinspection_of: target } : {}),
      operational_status: seasonal ? "seasonal_unavailable" : status,
      ...(seasonal
        ? { seasonal_basis: status === "suspected" ? "suspected" : "confirmed" }
        : {}),
      free_without_purchase: values.free_without_purchase === "yes",
      potable_water_confirmed:
        form.get("potable_water_confirmed") === "confirmed",
      nonpotable: form.get("potable_water_confirmed") === "nonpotable",
      business_participation_confirmed:
        kind === "business" && form.has("business_participation_confirmed"),
    };
    if (
      !inspection.safeParse({
        ...fields,
        photos: photos.map(() => crypto.randomUUID()),
      }).success
    )
      return setError(
        "Check required fields. Use “Unknown” for hours or accessibility if needed.",
      );
    try {
      const pending = [...photos];
      for (const [i, item] of pending.entries()) {
        if (item.id) continue;
        const update = (pct: number) => {
          setPercent(pct < 100 ? pct : undefined);
          setProgress(
            "Photo " +
              (i + 1) +
              " of " +
              pending.length +
              " · " +
              (pct < 100 ? pct + "% uploaded" : "processing securely…"),
          );
        };
        update(0);
        pending[i] = {
          file: item.file,
          id: await upload(user, item.file, update),
        };
        setPhotos([...pending]);
      }
      setPercent(undefined);
      setProgress("Saving private inspection…");
      const response = await fetch("/api/field", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Field-User": user,
          "X-Field-Request": "inspection",
        },
        body: JSON.stringify({ ...fields, photos: pending.map((p) => p.id) }),
      });
      const result = await response.json();
      if (!response.ok || !result.saved)
        throw Error(result.error || "Unable to submit. Please retry.");
      window.location.replace("/volunteer/submissions?saved=yes");
    } catch (err) {
      setProgress("");
      setError(
        err instanceof Error
          ? err.message
          : "Unable to submit. Check your connection.",
      );
    }
  }
  return (
    <div className="field" role="main">
      <div className="field-wrap">
        <a href="/volunteer">← Volunteer portal</a>
        <div>
          <small>ARWater · Fort Smith, Arkansas</small>
          <h1>{target ? "Field reinspection" : "New field inspection"}</h1>
          {target && (
            <p>
              {identity
                ? "Verify the name and address below."
                : "Check the location identity before submission."}{" "}
              Take a new GPS reading and confirm all conditions during this
              visit. For fountains, take a new photograph now. Do not reuse
              earlier evidence.
            </p>
          )}
          <p>
            Record what you observe on site. Only submit real inspections. Your
            report stays private for review.
          </p>
        </div>
        <form onSubmit={submit} method="post" noValidate>
          <div className="visit-progress">
            <b>{count} of 5 sections complete</b>
            <progress aria-label="Inspection progress" max={5} value={count} />
            <small>
              All fields are required unless marked optional. Unsure? Choose the
              unconfirmed finding.
            </small>
          </div>
          <fieldset disabled={!!progress}>
            <legend>1 · Water source</legend>
            <label>
              Source type
              <select
                name="kind"
                required
                disabled={!!target}
                value={kind}
                onChange={(e) => {
                  setKind(e.target.value);
                  setValues((old) => ({
                    ...old,
                    operational_status: "",
                    potable_water_confirmed: "",
                    free_without_purchase: "",
                    participation: "",
                  }));
                  touch({});
                }}
              >
                <option value="" disabled>
                  Choose a source
                </option>
                <option value="fountain">Drinking fountain</option>
                <option value="business">Business</option>
              </select>
              {attempted && !kind && (
                <small role="alert">Choose a source type.</small>
              )}
              {target && <input type="hidden" name="kind" value={kind} />}
            </label>
            <label>
              Location name
              <input {...bind("name")} required maxLength={150} />
              {missing("name", "Enter a name people can recognize.")}
            </label>
            <label>
              Street address
              <input {...bind("address")} required maxLength={300} />
              {missing("address", "Enter the street address.")}
            </label>
            {kind === "business" && (
              <label className="tick">
                <input
                  type="checkbox"
                  required
                  name="business_participation_confirmed"
                  checked={!!values.participation}
                  onChange={(e) =>
                    setValues({
                      ...values,
                      participation: e.target.checked ? "yes" : "",
                    })
                  }
                />
                A business representative confirmed participation.{" "}
                {missing(
                  "participation",
                  "Permission is required to submit a business.",
                )}
              </label>
            )}
          </fieldset>
          <fieldset disabled={!!progress}>
            <legend>2 · Site position</legend>
            <p>
              Stand beside the water source. Only the latest successful reading
              and final pin are saved with this inspection. OpenStreetMap
              receives map tile requests.
            </p>
            <button
              id="capture-reading"
              type="button"
              disabled={locating}
              onClick={capture}
            >
              {locating ? (
                <LoadingWater inline>Measuring…</LoadingWater>
              ) : (
                <>
                  <LocateFixed size={18} />
                  {gps ? "Measure again" : "Capture GPS"}
                </>
              )}
            </button>
            {attempted && !gps && (
              <p role="alert">Measure your position beside the source.</p>
            )}
            {gpsError && <p role="alert">{gpsError}</p>}
            {gps && initial && pin && (
              <>
                <div role="status">
                  <b>Accuracy ±{gps.measured_accuracy_m} m</b>
                  <small>
                    Measured {gps.measured_latitude.toFixed(7)},{" "}
                    {gps.measured_longitude.toFixed(7)}
                  </small>
                </div>
                {gps.measured_accuracy_m > 5 && kind === "fountain" && (
                  <p>
                    Manual position confirmation will be required before
                    approval. Moving the pin alone does not verify precision.
                  </p>
                )}
                <p>
                  Drag the blue pin, tap the map or use the pin’s arrow keys.
                  Measuring again resets the pin.
                </p>
                <div inert={!!progress || locating}>
                  <PinMap initial={initial} onMove={setPin} />
                </div>
                <small aria-live="polite">
                  Pin {pin.latitude.toFixed(7)}, {pin.longitude.toFixed(7)}
                </small>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => reset(gps)}
                >
                  Reset pin to GPS
                </button>
              </>
            )}
          </fieldset>
          <fieldset disabled={!!progress}>
            <legend>
              3 · Photographs {kind === "business" ? "(optional)" : ""} ·{" "}
              {photos.length}/3
            </legend>
            <p>
              {kind === "business"
                ? ""
                : "Include at least one fresh photo for a fountain. "}
              Up to three JPEG, PNG or WebP files, 12 MB each. Avoid faces,
              plates and personal information. Photos stay on this device until
              you submit. The server removes image metadata before private
              storage.
            </p>
            <label>
              <span className="flex gap-2">
                <Camera size={20} />
                Take a photo
              </span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                onChange={(e) => add(e.target)}
              />
            </label>
            <label>
              Choose from device
              <input
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => add(e.target)}
              />
            </label>
            {photos.map(({ file, id }, i) => (
              <div key={i} className="flex items-center justify-between gap-2">
                <Preview file={file} />
                <span>
                  {file.name} {id ? "· uploaded" : ""}
                </span>
                <button
                  className="secondary"
                  type="button"
                  aria-label={"Remove photo " + (i + 1)}
                  onClick={() => {
                    setPhotos(photos.filter((_, j) => i !== j));
                    setPhotoError("");
                  }}
                >
                  <Trash2 size={18} />
                </button>
              </div>
            ))}
            {attempted && kind === "fountain" && photos.length === 0 && (
              <p role="alert">Add a photo taken at this visit.</p>
            )}
            {photoError && <p role="alert">{photoError}</p>}
          </fieldset>
          <fieldset disabled={!!progress}>
            <legend>4 · Water condition</legend>
            <label>
              Operating status
              <select {...bind("operational_status")} required>
                <option value="" disabled>
                  Choose what you observed
                </option>
                <option value="working">Working</option>
                <option value="broken">
                  Out of service · evidence of malfunction
                </option>
                <option value="seasonal_unavailable">
                  Seasonal closure · confirmed
                </option>
                {kind === "fountain" && (
                  <option value="suspected">
                    Seasonal closure · suspected
                  </option>
                )}
                <option value="unknown">Unable to verify operation</option>
              </select>
              {missing(
                "operational_status",
                "Choose a finding or unable to verify.",
              )}
            </label>
            {kind === "fountain" && (
              <small>
                An intact fountain with no flow in cold weather may suggest a
                seasonal closure. Damage or other credible evidence can
                establish a fault in any season. No flow in warm weather can
                support a fault finding. Temperature alone cannot prove one.
              </small>
            )}
            <label>
              Drinking water
              <select {...bind("potable_water_confirmed")} required>
                <option value="" disabled>
                  Choose a water finding
                </option>
                <option value="unknown">Potability unconfirmed</option>
                <option value="confirmed">Potable water confirmed</option>
                <option value="nonpotable">Nonpotable · Do not drink</option>
              </select>
              {missing("potable_water_confirmed", "Choose a water finding.")}
            </label>
            <small>
              Flow, appearance and temperature cannot establish potability.
              Record posted warnings. Do not taste the water to check.
            </small>
            <label>
              {status === "suspected"
                ? "Why do you suspect seasonal closure?"
                : status === "seasonal_unavailable"
                  ? "Who or what confirms the closure?"
                  : status === "broken"
                    ? "Evidence of malfunction"
                    : "Inspection notes (optional)"}
              <textarea
                {...bind("inspection_notes")}
                required={evidence}
                maxLength={3000}
                placeholder={
                  status === "suspected"
                    ? "Describe no flow, cold conditions and the intact fixture. This is an inference."
                    : status === "seasonal_unavailable"
                      ? "Record the posted notice, schedule or operator confirmation."
                      : status === "broken"
                        ? "Describe damage, a failed control or another sign of malfunction."
                        : undefined
                }
              />
              {evidence &&
                missing(
                  "inspection_notes",
                  "Describe the evidence for this finding.",
                )}
            </label>
          </fieldset>
          <fieldset disabled={!!progress}>
            <legend>5 · Public access</legend>
            <label>
              {kind === "business"
                ? "Does the business offer free water without purchase?"
                : "Can anyone reach the fountain without payment?"}
              <select {...bind("free_without_purchase")} required>
                <option value="" disabled>
                  Choose an access finding
                </option>
                <option value="yes">Yes · confirmed</option>
                <option value="unknown">Free access not confirmed</option>
              </select>
              {missing(
                "free_without_purchase",
                "Record whether free access was confirmed.",
              )}
            </label>
            {kind === "fountain" && (
              <small>
                Record access even when no water flows. Note any fees or
                restrictions below.
              </small>
            )}
            <label>
              Access instructions
              <textarea
                {...bind("access_instructions")}
                required
                maxLength={1500}
                placeholder={
                  kind === "business"
                    ? "Where and how to request water"
                    : "Entrance, route and nearby landmarks"
                }
              />
              {missing(
                "access_instructions",
                "Describe how to reach the source.",
              )}
            </label>
            <label>
              Opening hours
              <input
                {...bind("operating_hours")}
                required
                placeholder="Enter Unknown if unsure"
                maxLength={500}
              />
              {missing("operating_hours", "Enter the hours or Unknown.")}
            </label>
            <label>
              Accessibility
              <textarea
                {...bind("accessibility")}
                required
                placeholder="Steps, paths, barriers or Unknown"
                maxLength={1000}
              />
              {missing(
                "accessibility",
                "Describe accessibility or enter Unknown.",
              )}
            </label>
          </fieldset>
          <section className="visit-summary" aria-label="Submission summary">
            <h2>Check before submitting</h2>
            <p>
              <b>{values.name || "Name required"}</b> ·{" "}
              {values.address || "Address required"}
            </p>
            <p>
              {kind || "Select type"} ·{" "}
              {gps && pin
                ? "GPS ±" +
                  gps.measured_accuracy_m +
                  " m" +
                  (pin.latitude !== gps.measured_latitude ||
                  pin.longitude !== gps.measured_longitude
                    ? " · Pin adjusted"
                    : "")
                : "GPS required"}{" "}
              · Photos {photos.length}
            </p>
            <p>
              {status === "suspected"
                ? "Suspected seasonal closure · Unconfirmed"
                : status === "seasonal_unavailable"
                  ? "Seasonal closure reported confirmed"
                  : conditions[status as keyof typeof conditions] ||
                    "Choose operating status"}{" "}
              ·{" "}
              {values.potable_water_confirmed === "nonpotable"
                ? "Do not drink"
                : values.potable_water_confirmed === "confirmed"
                  ? "Potable water confirmed"
                  : values.potable_water_confirmed
                    ? "Potability unconfirmed"
                    : "Choose water finding"}
            </p>
            <p>
              {values.free_without_purchase === "yes"
                ? "Free access confirmed"
                : values.free_without_purchase
                  ? "Free access unconfirmed"
                  : "Choose access finding"}{" "}
              · {values.operating_hours || "Hours required"}
            </p>
            {kind === "business" &&
              (values.potable_water_confirmed !== "confirmed" ||
                values.free_without_purchase !== "yes") && (
                <p>
                  Business listings require confirmed free drinking water before
                  publication.
                </p>
              )}
            {values.access_instructions && (
              <p>Access · {values.access_instructions}</p>
            )}
            {values.accessibility && (
              <p>Accessibility · {values.accessibility}</p>
            )}
            {values.inspection_notes && (
              <p>Field notes · {values.inspection_notes}</p>
            )}
            <small>
              Submit only this visit. An administrator will review the
              inspection privately.
            </small>
          </section>
          {progress && (
            <div className="transfer">
              <LoadingWater>{progress}</LoadingWater>
              <progress
                aria-label="Photo upload and processing"
                max={100}
                value={percent}
              />
            </div>
          )}
          {error && <p role="alert">{error}</p>}
          <button disabled={!!progress || locating} type="submit">
            {progress ? (
              <LoadingWater inline>Submitting…</LoadingWater>
            ) : (
              "Submit for review"
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
