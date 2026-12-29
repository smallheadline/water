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
  const { reinspect, kind } = await searchParams;
  if (
    reinspect !== undefined &&
    (!z.uuid().safeParse(reinspect).success ||
      !["business", "fountain"].includes(kind))
  )
    notFound();
  return (
    <InspectionForm user={session.id} target={reinspect} targetKind={kind} />
  );
}
