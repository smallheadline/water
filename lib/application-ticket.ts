import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
// A short-lived form nonce, never a visitor identifier. No browser storage.
function signature(token: string, body: string) {
  return createHmac("sha256", token)
    .update("apply-v1:" + body)
    .digest("hex");
}
export function issueForm(token: string, now = Date.now()) {
  const body = randomUUID() + "." + now;
  return body + "." + signature(token, body);
}
export function verifyForm(token: string, form: unknown, now = Date.now()) {
  if (
    typeof form !== "string" ||
    !/^[a-f0-9-]{36}\.\d{13}\.[a-f0-9]{64}$/.test(form)
  )
    return null;
  const [id, issued, mac] = form.split(".");
  const elapsed = now - Number(issued);
  if (elapsed < 1500 || elapsed > 60 * 60 * 1000) return null;
  return timingSafeEqual(
    Buffer.from(mac),
    Buffer.from(signature(token, id + "." + issued)),
  )
    ? id
    : null;
}
