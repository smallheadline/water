import { redirect } from "next/navigation";
import { fieldSession } from "../../../lib/session";
import { cleanupPictures } from "../../../lib/community-server";
import { Submit } from "../../feedback";
export function PictureControl({
  ticket,
  report = false,
  admin = false,
}: {
  ticket: string;
  report?: boolean;
  admin?: boolean;
}) {
  async function action(form: FormData) {
    "use server";
    const session = await fieldSession();
    if (!session || (admin && session.role !== "admin")) redirect("/login");
    const { error } = await session.client.rpc("picture_action", {
      ticket,
      operation: report ? "report" : "remove",
      reason: String(form.get("reason") || ""),
      confirmed: form.has("confirm"),
    });
    if (!error && !report) await cleanupPictures().catch(() => false);
    const status = error ? "failed" : "saved";
    redirect(
      admin
        ? "/admin/manage?tab=users&status=" + status
        : report
          ? "/volunteer/leaderboard?report=" + status
          : "/volunteer/profile?status=" + (error ? "error" : "saved"),
    );
  }
  return (
    <details>
      <summary>{report ? "Report picture" : "Remove picture"}</summary>
      <form action={action}>
        {admin && (
          <label>
            Reason for removal
            <textarea required maxLength={600} name="reason" />
          </label>
        )}
        <label className="tick">
          <input type="checkbox" name="confirm" required />
          {report
            ? "Send this picture to administrators for review."
            : "Remove this picture and use the default avatar."}
        </label>
        <Submit>Confirm</Submit>
      </form>
    </details>
  );
}
