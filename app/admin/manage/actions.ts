"use server";
import { administrator } from "../access";
import {
  cleanupPictures,
  communityService,
} from "../../../lib/community-server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

export async function manage(form: FormData) {
  const { client } = await administrator();
  const target_id = String(form.get("target")),
    operation = String(form.get("operation")),
    reason = String(form.get("reason") ?? "").trim();
  const site = form.get("type") === "location";
  const url =
    "/admin/manage?tab=" + (site ? "locations" : "users") + "&status=";
  if (
    !z.uuid().safeParse(target_id).success ||
    !form.has("confirm") ||
    !reason ||
    reason.length > 600 ||
    ((operation === "delete" || operation === "purge") &&
      form.get("phrase") !== "DELETE " + target_id)
  )
    redirect(url + "invalid");
  let result = "invalid";
  if (site) {
    const { error } = await client.rpc("manage_site", {
      target_id,
      operation,
      expected_revision: Number(form.get("revision")),
      reason,
      confirmation: operation === "purge" ? form.get("phrase") : "confirm",
    });
    if (!error) {
      for (const path of [
        "/",
        "/es",
        "/directory",
        "/es/directory",
        "/sitemap.xml",
        "/location/" + target_id,
        "/es/location/" + target_id,
      ])
        revalidatePath(path);
      result = "saved";
    }
  } else if (operation === "picture") {
    const { error } = await client.rpc("picture_action", {
      ticket: target_id,
      operation: "remove",
      reason,
      confirmed: true,
    });
    if (!error) {
      result = "saved";
      await cleanupPictures().catch(() => false);
    }
  } else if (operation === "reverse") {
    const { error } = await client.rpc("moderate", {
      p_action: "reverse",
      p_reason: reason,
      p_target: target_id,
    });
    if (!error) result = "saved";
  } else {
    const { data, error } = await client.rpc("manage_member", {
      target_id,
      operation,
      reason,
      confirmed: true,
    });
    if (!error && data === target_id) {
      result = "saved";
      if (operation === "delete") {
        result = "partial";
        try {
          const service = communityService();
          await cleanupPictures();
          if (
            service &&
            (await administrator()).id &&
            !(await service.auth.admin.deleteUser(data, true)).error
          )
            result = "saved";
        } catch {
          /* Portal remains closed. Only an administrator can retry. */
        }
      }
    }
  }
  redirect(url + result);
}
