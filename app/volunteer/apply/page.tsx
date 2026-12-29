import { intakeToken } from "../../../lib/intake-server";
import { issueForm } from "../../../lib/application-ticket";
export const dynamic = "force-dynamic";
import { PublicLanguage } from "../../language";
import Application from "./application";
export const metadata = { title: "Become a volunteer | ARWater" };
export default function Page() {
  const token = intakeToken();
  return (
    <PublicLanguage>
      <Application ticket={token ? issueForm(token) : ""} />
    </PublicLanguage>
  );
}
