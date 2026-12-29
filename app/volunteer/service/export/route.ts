import { download } from "../export";
export async function GET() {
  return download(false);
}
