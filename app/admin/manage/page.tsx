import { administrator } from "../access";
import { z } from "zod";
import { Pagination, pageNumber } from "../../pagination";
import Rules from "./rules";
import Management from "./records";
export default async function Records({
  searchParams,
}: {
  searchParams: Promise<{
    tab?: string;
    status?: string;
    page?: string;
    q?: string;
    filter?: string;
    kind?: string;
    member?: string;
  }>;
}) {
  const { client } = await administrator();
  const query = await searchParams;
  const { status } = query;
  const member = z.uuid().safeParse(query.member);
  const tab =
    query.tab === "history" && member.success
      ? "history"
      : query.tab === "users"
        ? "users"
        : "locations";
  const page = pageNumber(query.page);
  const q = typeof query.q === "string" ? query.q.trim().slice(0, 100) : "";
  const filter =
    typeof query.filter === "string" ? query.filter.slice(0, 32) : "";
  const kind =
    tab === "locations" &&
    (query.kind === "business" || query.kind === "fountain")
      ? query.kind
      : "";
  const params = {
    tab,
    q,
    filter,
    kind,
    ...(member.success ? { member: member.data } : {}),
  };
  const { data, error } = await client.rpc("management_records", {
    p_tab: tab,
    p_page: page,
    p_search: q,
    p_status: filter,
    p_kind: kind,
    p_member: member.data ?? null,
  });
  return (
    <div className="field" role="main">
      <div className="field-wrap">
        <a href="/admin">← Dashboard</a>
        <h1>Manage records</h1>
        <nav className="period">
          <a href="?tab=locations">Locations</a>
          <a href="?tab=users">Accounts</a>
        </nav>
        {tab === "users" && <Rules />}
        {status && (
          <p role="status">
            {status === "saved"
              ? "Change recorded."
              : status === "partial"
                ? "Portal account closed. Auth deletion needs a retry. Check server configuration."
                : "No change. Confirm your action, eligibility and revision."}
          </p>
        )}
        {error || !data ? (
          <p role="alert">Records unavailable.</p>
        ) : (
          <>
            <Management
              tab={tab}
              data={data}
              q={q}
              filter={filter}
              kind={kind}
            />
            <Pagination page={page} total={data.total} params={params} />
          </>
        )}
      </div>
    </div>
  );
}
