"use server";
import { z } from "zod";
import { redirect } from "next/navigation";
import { administrator } from "./access";
const decision = z.enum([
  "approve",
  "reject",
  "edit",
  "reinspect",
  "suspend",
  "restore",
]);
export async function saveReview(previous: string, form: FormData) {
  const { client } = await administrator();
  const id = z.uuid().safeParse(form.get("id"));
  const action = decision.safeParse(form.get("action"));
  if (!id.success || !action.success)
    return "Invalid request. Reload the page.";
  const review = ["approve", "reject", "reinspect"].includes(action.data);
  const p_input: Record<string, string | boolean> = {
    confirmed: form.get("confirmed") === "on",
    material: form.get("material") === "on",
    distinct_site:
      action.data === "approve" && form.get("distinct_site") === "on",
    seasonal_confirmed: form.has("seasonal_confirmed"),
    potable: form.get("potable") === "on",
    free: form.get("free") === "on" || form.get("public_access") === "on",
    public_access: form.get("public_access") === "on",
    participation: form.get("participation") === "on",
    fresh_photo: form.get("fresh_photo") === "on",
  };
  for (const field of [
    "notes",
    "feedback",
    "seasonal_evidence",
    "access_evidence",
    "distinct_reason",
    "revision",
    "geography",
    "method",
    "latitude",
    "longitude",
    "name",
    "address",
    "access_instructions",
    "operating_hours",
    "accessibility",
    "days",
    "potability",
    "operational_status",
  ]) {
    const value = form.get(field);
    if (typeof value === "string") p_input[field] = value.trim();
  }
  if (
    (action.data === "reject" || action.data === "suspend") &&
    !form.has("intent")
  )
    return "Confirm this action before saving.";
  const { error, data } = await client.rpc(
    review ? "admin_review" : "admin_manage",
    {
      p_id: id.data,
      p_action: action.data,
      p_input,
      ...(review ? {} : { p_revision: Number(form.get("revision")) }),
    },
  );
  if (error || !data) {
    if (error?.message === "Seasonal closure evidence required")
      return "Document the source of the closure confirmation.";
    if (error?.message === "Possible duplicate location")
      return "Possible duplicate. Compare existing locations. Only override for a physically distinct source and explain how you verified it.";
    if (error?.code === "PT422")
      return "A name or address change requires a new field reinspection. Only case and whitespace corrections are allowed here.";
    if (error?.message === "Fresh inspection required")
      return "A fresh inspection is required to confirm renewed flow or extend an expired deadline.";
    if (error?.code === "PT412")
      return "Complete a current reinspection after suspension before restoring this site.";
    if (error?.message === "Fresh fountain photograph required")
      return "A new, unique on-site photo from this field visit is required.";
    if (error?.code === "PT409")
      return "Another reviewer changed this record. Reload before continuing.";
    if (error?.code === "42501")
      return "Your access has changed. Sign in again.";
    return "Could not save. Check the confirmations, evidence, position and required notes. Reload to confirm the current status before retrying.";
  }
  redirect(
    "/admin/" +
      (action.data === "reject" ? "inspection" : "location") +
      "/" +
      data +
      "?done=" +
      action.data,
  );
}
