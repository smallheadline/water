import { fieldRequest, fail } from "../../../lib/field-request";
import { inspection } from "../../../lib/inspection";
export async function POST(request: Request) {
  const ctx = await fieldRequest(request, 48000);
  if (ctx instanceof Response) return ctx;
  let input;
  try {
    input = JSON.parse(ctx.bytes.toString("utf8"));
  } catch {
    return fail("Invalid inspection.");
  }
  const parsed = inspection.safeParse(input);
  if (!parsed.success)
    return fail("Check the required fields, coordinates and photos.", 422);
  const { photos, ...fields } = parsed.data;
  const { error } = await ctx.client.from("submissions").insert({
    ...fields,
    gps_accuracy_m: fields.measured_accuracy_m,
    photo_paths: photos.map((id) => ctx.id + "/" + id + ".jpg"),
  });
  if (error) {
    if (error.code === "PT412")
      return fail(
        "Choose a replacement username in Profile & privacy before submitting.",
        412,
      );
    if (error.code === "PT409")
      return fail(
        "This record is blocked or removed. Contact an administrator if this is a different location.",
        409,
      );
    if (error.code === "PT429")
      return fail(
        "One pending observation and four attempts per day until verified. Check My submissions.",
        429,
      );
    // Retry after a lost response is safe only for a row visible under the same user's RLS.
    if (error.code === "23505") {
      const { data } = await ctx.client
        .from("submissions")
        .select("id")
        .eq("id", fields.id)
        .maybeSingle();
      if (data) return Response.json({ saved: true });
    }
    return fail(
      "Could not save. Check your device clock, access and inspection details, then retry.",
      422,
    );
  }
  return Response.json({ saved: true });
}
