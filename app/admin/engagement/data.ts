import { administrator } from "../access";
type Data = {
  impact: {
    sources: number;
    working: number;
    broken: number;
    seasonal: number;
    unknown: number;
    fountains: number;
    businesses: number;
    visits: number;
    contributors: number;
  };
  members: {
    handle: string;
    assignment: string;
    role: string;
    units: number;
    listed: boolean;
    chosen: boolean;
    contributions: number;
  }[];
  reports: {
    id: string;
    description: string;
    created_at: string;
    location_id: string;
    name: string;
  }[];
  ledger: {
    inspection: string;
    basis: string;
    handle: string;
    units: number;
    awarded: string;
    reason: string | null;
    recorded: string | null;
    approved_by: string | null;
    reversed_by: string | null;
  }[];
  schedule: { id: string; name: string; due: string; overdue: boolean }[];
};
export async function engagement() {
  const session = await administrator();
  const { data, error } = await session.client.rpc("admin_engagement");
  return (error || !data?.impact ? null : data) as Data | null;
}
export function metrics(d: Data) {
  return {
    "Currently verified": d.impact.sources,
    "Verified working": d.impact.working,
    "Verified broken": d.impact.broken,
    "Verified seasonally unavailable": d.impact.seasonal,
    "Verified status unknown": d.impact.unknown,
    Fountains: d.impact.fountains,
    Businesses: d.impact.businesses,
    "Completed reinspections": d.impact.visits,
    "Active contributors": d.impact.contributors,
    "Active volunteer accounts": d.members.filter((m) => m.role === "volunteer")
      .length,
    "Leaderboard participants": d.members.filter((m) => m.listed).length,
    "Overdue public sites": d.schedule.filter((s) => s.overdue).length,
    "Open reports": d.reports.length,
  };
}
