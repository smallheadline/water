"use server";
import { publicClient } from "../lib/directory";
import { z } from "zod";
export async function sendReport(site: string, issue: string) {
  if (
    !z.uuid().safeParse(site).success ||
    typeof issue !== "string" ||
    issue.length > 40
  )
    return "invalid";
  const { error } = await publicClient().rpc("report_problem", {
    p_site: site,
    p_issue: issue,
  });
  return !error ? "sent" : error.code === "PT429" ? "limited" : "error";
}
