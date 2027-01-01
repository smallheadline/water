import { listSites, publicClient } from "../../../lib/directory";
import { fieldSession } from "../../../lib/session";
import { redirect } from "next/navigation";
import InspectionForm from "./inspection-form";
import { z } from "zod";
import { notFound } from "next/navigation";
export default async function Collect({
  searchParams,
}: {
  searchParams: Promise<{ reinspect?: string; kind?: string }>;
}) {
  const session = await fieldSession();
  if (!session) redirect("/login");
  if (
    session.role === "volunteer" &&
    (await session.client.rpc("my_qualification")).data === "pending"
  )
    redirect("/volunteer/submissions?status=pending");
  const { reinspect, kind } = await searchParams;
  if (
    reinspect !== undefined &&
    (!z.uuid().safeParse(reinspect).success ||
      !["business", "fountain"].includes(kind))
  )
    notFound();
  // Pre-fill identity only. Never carry GPS, photographs or findings between visits.
  let identity: { name: string; address: string } | undefined;
  if (reinspect) {
    const target =
      session.role === "admin"
        ? (
            await session.client.rpc("admin_detail", {
              p_id: reinspect,
              p_managed: true,
            })
          ).data
        : (await listSites(publicClient(), reinspect).catch(() => []))[0];
    if (target?.kind === kind)
      identity = { name: target.name, address: target.address };
  }
  return (
    <InspectionForm
      key={reinspect || "new"}
      identity={identity}
      user={session.id}
      target={reinspect}
      targetKind={kind}
    />
  );
}
