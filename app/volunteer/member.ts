import "server-only";
import { redirect } from "next/navigation";
import { fieldSession } from "../../lib/session";
import type { Category } from "../../lib/progress";
export type Score = {
  username: string;
  avatar: string;
  picture?: string;
  rank: number;
  me: boolean;
  units: number;
  fountains: number;
  businesses: number;
  visits: number;
};
export type Summary = {
  username: string;
  avatar: string;
  picture?: string;
  since: string;
  chosen: boolean;
  listed: boolean;
  rank: number | null;
  pending: number;
  accepted: number;
  rejected: number;
  completed: number;
  milestones: Category[];
  total: number;
  board: Score[];
  history: { category: Category; units: number; awarded: string }[];
};
export async function member(period = "all", page = 1) {
  const session = await fieldSession();
  if (!session) redirect("/login");
  const { data, error } = await session.client.rpc("volunteer_summary", {
    p_period: period,
    p_page: page,
  });
  return (
    error || !Array.isArray(data?.milestones) ? null : data
  ) as Summary | null;
}
export function localDate(value: string) {
  return new Date(value).toLocaleDateString("en-US", {
    timeZone: "America/Chicago",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}
