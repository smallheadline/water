import { redirect } from "next/navigation";
import { fieldSession } from "../../../lib/session";
import { schedule } from "../schedule";
import WorkMap from "./work-map";

export default async function Fieldwork() {
  if (!(await fieldSession())) redirect("/login");
  const sites = await schedule();
  return (
    <div className="field" role="main">
      <div className="field-wrap">
        <a href="/volunteer">← Volunteer portal</a>
        <h1>Reinspection map</h1>
        <p>
          Recommended visits within 14 days, past targets and sources needing
          attention. Coordinate with FSSP before visiting. Only enter safe,
          permitted areas. Routine targets do not extend verification deadlines.
          Repeat points require at least 21 days.
        </p>
        {sites ? (
          <WorkMap sites={sites} />
        ) : (
          <p role="alert">Could not load the fieldwork map.</p>
        )}
      </div>
    </div>
  );
}
