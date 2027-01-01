import { languageUrls } from "./urls.ts";

// This verification value is public by design. Accept only a dedicated 16-byte hex value.
export function verificationKey(value?: string) {
  return value && /^[0-9a-f]{32}$/.test(value) ? value : undefined;
}

export function changedUrls(base: string, paths: string[]) {
  if (base !== "https://arwater.org")
    throw Error("Expected the ARWater production origin.");
  const urls = new Set<string>();
  for (const path of paths) {
    if (
      !["/", "/about", "/directory"].includes(path) &&
      !/^\/location\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
        path,
      )
    )
      throw Error("Use only public English paths, without parameters.");
    const { en, es } = languageUrls(base, path);
    urls.add(en);
    urls.add(es);
  }
  if (!urls.size || urls.size > 10000)
    throw Error("Supply between 1 and 5000 changed paths.");
  return [...urls];
}

export async function notify(
  base: string,
  paths: string[],
  value?: string,
  send = fetch,
) {
  const urlList = changedUrls(base, paths);
  const key = verificationKey(value);
  if (!key) throw Error("Set the dedicated INDEXNOW_KEY first.");
  const response = await send("https://api.indexnow.org/indexnow", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(10000),
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({
      host: new URL(base).host,
      key,
      keyLocation: base + "/indexnow.txt",
      urlList,
    }),
  });
  if (![200, 202].includes(response.status))
    throw Error("IndexNow returned HTTP " + response.status);
  return response.status;
}
