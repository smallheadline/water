import { origin } from "../lib/urls.ts";
import { changedUrls, notify } from "../lib/indexnow.ts";
const args = process.argv.slice(2);
if (args[0] === "--send") {
  console.log(
    "IndexNow HTTP",
    await notify(origin, args.slice(1), process.env.INDEXNOW_KEY),
  );
} else {
  console.log("Preview only", changedUrls(origin, args));
}
