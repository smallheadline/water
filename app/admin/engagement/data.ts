import { administrator } from "../access";
type Data = {
  counts: Record<string, number>;
  impact: {
    sources: number;
    available: number;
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
export async function engagement(pages: Record<string, number> = {}) {
  const session = await administrator();
  const { data, error } = await session.client.rpc("admin_engagement", pages);
  return (error || !data?.impact ? null : data) as Data | null;
}
export function metrics(d: Data) {
  return {
    "Recorded infrastructure": d.impact.sources,
    "Available drinking water": d.impact.available,
    "Out of service": d.impact.broken,
    "Seasonally unavailable": d.impact.seasonal,
    Unconfirmed: d.impact.unknown,
    Fountains: d.impact.fountains,
    Businesses: d.impact.businesses,
    "Completed reinspections": d.impact.visits,
    "Active contributors": d.impact.contributors,
    "Active volunteer accounts": d.counts.volunteers,
    "Leaderboard participants": d.counts.listed,
    "Overdue public sites": d.counts.overdue,
    "Open reports": d.counts.reports,
  };
}
