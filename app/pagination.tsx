export function pageNumber(value?: string) {
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= 1 && n <= 1000000 ? n : 1;
}
export function Pagination({
  page,
  total,
  params,
  field = "page",
  label = "Results",
}: {
  page: number;
  total: number;
  params: Record<string, string>;
  field?: string;
  label?: string;
}) {
  if (page === 1 && !(total > 20)) return null;
  const href = (n: number) =>
    "?" + new URLSearchParams({ ...params, [field]: String(n) });
  return (
    <nav className="period" aria-label={label}>
      {page > 1 && <a href={href(page - 1)}>Previous</a>}
      <span>
        Page {page} of {Math.max(1, Math.ceil(total / 20))}
      </span>
      {page * 20 < total && <a href={href(page + 1)}>Next</a>}
    </nav>
  );
}
