import { csvRow } from "../../../../lib/csv";
import { engagement, metrics } from "../data";
export async function GET() {
  const data = await engagement();
  if (!data) return new Response(null, { status: 503 });
  const rows = Object.entries(metrics(data)).map(([label, value]) =>
    csvRow([label, value]),
  );
  return new Response(["Metric,Count", ...rows, ""].join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="water-impact.csv"',
      "Cache-Control": "private, no-store",
    },
  });
}
