import { csvRow } from "../../../lib/csv";
import { records } from "./records";
export async function download(everyone: boolean) {
  const data = await records(everyone);
  if (!data) return new Response(null, { status: 503 });
  // Only constrained identifiers, categories, times and numeric totals.
  const rows = data.map((r) =>
    csvRow([
      r.handle,
      r.started,
      r.activity,
      r.minutes,
      r.credited ?? "",
      r.status,
      r.reviewed ?? "",
    ]),
  );
  return new Response(
    [
      "ARWater username,Central start,Activity,Requested minutes,Approved minutes,Status,Reviewed time",
      ...rows,
      "",
    ].join("\r\n"),
    {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="arwater-service.csv"',
        "Cache-Control": "private, no-store",
      },
    },
  );
}
