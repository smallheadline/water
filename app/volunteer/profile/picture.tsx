"use client";
import { portraitBody } from "./transport";
import { useState } from "react";
export function PictureUpload({ id }: { id: string }) {
  const [busy, wait] = useState(false),
    [error, set] = useState("");
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const file = new FormData(e.currentTarget).get("photo");
        if (!(file instanceof File) || file.size > 5 * 1024 * 1024)
          return set("Choose a photo up to 5 MiB.");
        wait(true);
        set("");
        try {
          const body = await portraitBody(file).catch(() => null);
          if (!body) {
            set(
              "Choose a valid image up to 20 megapixels, or try a smaller file.",
            );
            return;
          }
          const response = await fetch("/api/profile/image", {
            method: "POST",
            body,
            headers: { "x-field-request": "inspection", "x-field-user": id },
            cache: "no-store",
            redirect: "error",
          });
          if (response.ok) {
            location.assign("/volunteer/profile?status=saved");
            return;
          }
          set(
            response.status === 429
              ? "Upload limit reached. Try again later."
              : response.status === 422
                ? "Invalid image. Choose a single JPEG, PNG or WebP up to 20 megapixels."
                : "Could not upload. Check your session and try again.",
          );
        } catch {
          set("Upload failed. Check your connection.");
        } finally {
          wait(false);
        }
      }}
    >
      <fieldset>
        <legend>Profile picture</legend>
        <p>
          Choose an appropriate image without personal information. A custom
          picture replaces the default avatar wherever your profile is visible.
        </p>
        <label>
          JPEG, PNG or WebP · 5 MiB maximum
          <input
            type="file"
            name="photo"
            accept="image/jpeg,image/png,image/webp"
            required
          />
        </label>
        <small>Square crop · Two attempts per 10 minutes, six per day.</small>
        <button className="save" disabled={busy}>
          {busy ? "Uploading…" : "Upload profile picture"}
        </button>
        {error && <p role="alert">{error}</p>}
      </fieldset>
    </form>
  );
}
