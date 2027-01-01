import { fieldSession } from "../../../lib/session";
import { redirect } from "next/navigation";
import { PictureUpload } from "./picture";
import { PictureControl } from "./control";
import { member } from "../member";
import { Standing } from "../summary";
import { Submit } from "../../feedback";
async function save(form: FormData) {
  "use server";
  const session = await fieldSession();
  if (!session) redirect("/login");
  const { error } = await session.client.rpc("save_profile", {
    p_handle: String(form.get("username")).normalize("NFKC"),
    p_avatar: String(form.get("avatar")),
    p_listed: form.has("listed"),
  });
  redirect("/volunteer/profile?status=" + (error ? "error" : "saved"));
}
export default async function Profile({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const session = await fieldSession();
  if (!session) redirect("/login");
  const user = await member();
  const { status } = await searchParams;
  return (
    <div className="field" role="main">
      <div className="field-wrap">
        <a href="/volunteer">← Volunteer portal</a>
        <h1>Profile & privacy</h1>
        {!user ? (
          <p role="alert">Could not load your profile.</p>
        ) : (
          <>
            {status === "saved" && <p role="status">Profile saved.</p>}
            {status === "error" && (
              <p role="alert">
                Unable to save. Choose a unique, non-reserved username or check
                your access.
              </p>
            )}
            <Standing user={user} />
            {user.picture && <PictureControl ticket={user.picture} />}
            <PictureUpload id={session.id} />
            <form action={save}>
              <fieldset>
                <legend>
                  {user.chosen ? "Edit profile" : "Choose your username"}
                </legend>
                <label>
                  Username
                  <input
                    required
                    name="username"
                    minLength={3}
                    maxLength={20}
                    pattern="[A-Za-z][A-Za-z0-9_]{2,19}"
                    defaultValue={user.chosen ? user.username : ""}
                  />
                </label>
                <p>
                  Use a pseudonym, never your real name. Start with a letter.
                  Use 3–20 English letters, numbers or underscores. Staff names
                  are reserved.
                </p>
                <label>
                  Avatar
                  <select name="avatar" defaultValue={user.avatar}>
                    <option value="initials">Initials</option>
                    <option value="drop">Water drop</option>
                    <option value="compass">Compass</option>
                    <option value="river">River</option>
                  </select>
                </label>
                <label className="tick">
                  <input
                    type="checkbox"
                    name="listed"
                    defaultChecked={user.listed}
                  />
                  Show my username, avatar and scores to other active members on
                  the leaderboard.
                </label>
                <Submit>Save profile</Submit>
              </fieldset>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
