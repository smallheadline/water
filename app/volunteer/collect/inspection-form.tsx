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
      className="size-16 rounded-lg object-cover"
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
}: {
  user: string;
  target?: string;
  targetKind?: string;
}) {
  const [kind, setKind] = useState(target ? targetKind : "fountain");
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
    setPhotoError("");
    setPhotos([...photos, ...files.map((file) => ({ file }))]);
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (progress || locating) return;
    setError("");
    if (!gps || !pin) return setError("Capture a GPS reading first.");
    if (kind === "fountain" && !photos.length)
      return setError("Add a photograph of the fountain.");
    const form = new FormData(event.currentTarget);
    const requestId = id || crypto.randomUUID();
    setId(requestId);
    const fields = {
      ...Object.fromEntries(form),
      ...gps,
      ...pin,
      id: requestId,
      ...(target ? { reinspection_of: target } : {}),
      free_without_purchase: form.has("free_without_purchase"),
      potable_water_confirmed: form.has("potable_water_confirmed"),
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
          <small>FSSP · Fort Smith Water Access</small>
          <h1>{target ? "Field reinspection" : "New field inspection"}</h1>
          {target && (
            <p>
              Location ID {target}. Take a new GPS reading and confirm all
              conditions during this visit. For fountains, take a new photograph
              now. Do not reuse earlier evidence.
            </p>
          )}
          <p>
            Record what you observe on site. Only submit real inspections. Your
            report stays private for review.
          </p>
        </div>
        <form onSubmit={submit} method="post">
          <fieldset disabled={!!progress}>
            <legend>1 · Water source</legend>
            <label>
              Source type
              <select
                name="kind"
                disabled={!!target}
                value={kind}
                onChange={(e) => setKind(e.target.value)}
              >
                <option value="fountain">Drinking fountain</option>
                <option value="business">Business</option>
              </select>
              {target && <input type="hidden" name="kind" value={kind} />}
            </label>
            <label>
              Location name
              <input name="name" required maxLength={150} />
            </label>
            <label>
              Street address
              <input name="address" required maxLength={300} />
            </label>
            {kind === "business" && (
              <label className="tick">
                <input
                  type="checkbox"
                  required
                  name="business_participation_confirmed"
                />
                A business representative confirmed participation.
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
            <button type="button" disabled={locating} onClick={capture}>
              {locating ? (
                <LoadingWater inline>Measuring…</LoadingWater>
              ) : (
                <>
                  <LocateFixed size={18} />
                  {gps ? "Measure again" : "Capture GPS"}
                </>
              )}
            </button>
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
            <legend>3 · Photographs</legend>
            <p>
              {kind === "fountain"
                ? "Include at least one fountain photo."
                : "Optional for businesses."}{" "}
              Up to three JPEG, PNG or WebP files, 12 MB each. Avoid faces,
              plates and personal information. The server removes image metadata
              before private storage.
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
            {photoError && <p role="alert">{photoError}</p>}
          </fieldset>
          <fieldset disabled={!!progress}>
            <legend>4 · Access and condition</legend>
            <label>
              Access instructions
              <textarea name="access_instructions" required maxLength={1500} />
            </label>
            <label>
              Operating hours
              <input
                required
                name="operating_hours"
                placeholder="Enter Unknown if unsure"
                maxLength={500}
              />
            </label>
            <label>
              Accessibility
              <textarea
                required
                name="accessibility"
                placeholder="Describe steps, paths or barriers, or enter Unknown"
                maxLength={1000}
              />
            </label>
            <label>
              Operating status
              <select name="operational_status">
                {Object.entries(conditions).map(([key, value]) => (
                  <option value={key} key={key}>
                    {value}
                  </option>
                ))}
              </select>
            </label>
            <p>
              Check only what you confirmed. Unchecked items are recorded as
              unconfirmed.
            </p>
            <label className="tick">
              <input name="potable_water_confirmed" type="checkbox" />
              Potable drinking water confirmed
            </label>
            <label className="tick">
              <input name="free_without_purchase" type="checkbox" />
              Free water without purchase confirmed
            </label>
            <label>
              Inspection notes (optional)
              <textarea name="inspection_notes" maxLength={3000} />
            </label>
          </fieldset>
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
