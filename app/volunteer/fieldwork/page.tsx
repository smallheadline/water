import { redirect } from "next/navigation";
import { fieldSession } from "../../../lib/session";
import { listSites } from "../../../lib/directory";
import WorkMap from "./work-map";
import { opportunities } from "../../../lib/water";
export default async function Fieldwork() {
  if (!(await fieldSession())) redirect("/login");
  const sites = await listSites().catch(() => null);
  return (
    <div className="field" role="main">
      <div className="field-wrap">
        <a href="/volunteer">← Volunteer portal</a>
        <h1>Reinspection map</h1>
        <p>
          Overdue visits, upcoming deadlines within 14 days and sources needing
          attention. Coordinate with FSSP before visiting. Only enter safe,
          permitted areas. No early visits for points.
        </p>
        {sites ? (
          <WorkMap sites={opportunities(sites)} />
        ) : (
          <p role="alert">Could not load the fieldwork map.</p>
        )}
      </div>
    </div>
  );
}
