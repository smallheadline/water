import { fieldSession } from "./session";

export function fail(error: string, status = 400) {
  return Response.json({ error }, { status });
}
export async function fieldRequest(request: Request, limit: number) {
  const origin = request.headers.get("origin");
  if (
    origin !==
      new URL(request.url).protocol + "//" + request.headers.get("host") ||
    request.headers.get("x-field-request") !== "inspection"
  )
    return fail("Open the form from the volunteer portal.", 403);
  const session = await fieldSession();
  if (!session || session.id !== request.headers.get("x-field-user"))
    return fail(
      "Access expired or changed. Sign in again before submitting.",
      403,
    );
  if (!request.body || Number(request.headers.get("content-length")) > limit)
    return fail("Upload too large.", 413);
  const chunks: Uint8Array[] = [];
  let total = 0;
  const reader = request.body.getReader();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > limit) {
      await reader.cancel();
      return fail("Upload too large.", 413);
    }
    chunks.push(value);
  }
  return { ...session, bytes: Buffer.concat(chunks) };
}
