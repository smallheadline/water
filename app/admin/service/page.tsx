import { ServiceList, records } from "../../volunteer/service/records";
export default async function Review({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  return (
    <div className="program">
      <ServiceList
        admin
        rows={await records(true)}
        status={(await searchParams).status}
      />
    </div>
  );
}
