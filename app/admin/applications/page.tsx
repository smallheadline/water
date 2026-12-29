import { administrator } from "../access";
import Queue from "./queue";
export default async function Applications({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { client } = await administrator();
  const { data, error } = await client.rpc("recruitment");
  const { status } = await searchParams;
  return (
    <div className="program">
      <h1>Volunteer applications</h1>
      {status && (
        <p role={["saved", "requested"].includes(status) ? "status" : "alert"}>
          {status === "saved"
            ? "Recorded."
            : status === "requested"
              ? "Email requested. Check the invitation status below."
              : status === "configuration"
                ? "Invitation service is not configured."
                : status === "failure"
                  ? "Delivery not confirmed. Check the status before retrying."
                  : "Change unavailable. Check the account, current state and resend interval."}
        </p>
      )}
      {error || !data ? (
        <p role="alert">Applications unavailable.</p>
      ) : (
        <Queue {...data} />
      )}
    </div>
  );
}
