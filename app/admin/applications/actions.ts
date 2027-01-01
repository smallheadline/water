"use server";
import { administrator } from "../access";
import { sendInvitation } from "../../../lib/invitation-server";
import { redirect } from "next/navigation";
export async function decide(form: FormData) {
  const { client } = await administrator();
  const target = String(form.get("target")),
    decision = String(form.get("decision")),
    reason = String(form.get("reason") || "").trim();
  let status = "invalid";
  if (reason && reason.length <= 600) {
    if (decision === "invite")
      status = await sendInvitation(client, target, reason);
    else if (
      !["suspend", "revoke", "resume"].includes(decision) &&
      !(await client.rpc("staff_decision", { target, decision, reason })).error
    )
      status = "saved";
  }
  redirect("/admin/applications?status=" + status);
}
