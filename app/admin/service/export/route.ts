import { download } from "../../../volunteer/service/export";
export async function GET() {
  return download(true);
}
