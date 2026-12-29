// The caller supplies only the mode. Never accept paths or bucket IDs from CLI arguments.
export async function cleanup(service, apply = false) {
  const { data, error } = await service.rpc("field_photo_cleanup", {
    p_claim: apply,
  });
  if (error || !Array.isArray(data)) throw Error("Cleanup unavailable");
  const summary = {
    mode: apply ? "apply" : "preview",
    candidates: data.length,
    bytes: 0,
    completed: 0,
    failed: 0,
  };
  for (const { photo_id, object_path, stored_bytes } of data) {
    if (
      !/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/.test(object_path) ||
      !object_path.endsWith("/" + photo_id + ".jpg")
    )
      throw Error("Invalid cleanup result");
    summary.bytes += stored_bytes;
    if (!apply) {
      console.log("Candidate", photo_id, stored_bytes, "bytes reserved");
      continue;
    }
    try {
      const removal = await service.storage
        .from("field-evidence")
        .remove([object_path]);
      if (removal.error) throw Error();
      const done = await service.rpc("finish_field_cleanup", {
        p_id: photo_id,
      });
      if (done.error || !done.data) throw Error();
      summary.completed++;
    } catch {
      summary.failed++;
    }
  }
  return summary;
}
