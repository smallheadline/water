// Preserve numeric cells. Neutralize spreadsheet expressions before quoting.
// Normalize line separators so one exported record always occupies one line.
export function csvCell(value: string | number | null | undefined): string {
  if (value == null) return "";
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  const raw = String(value);
  let text = raw.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, " ");
  if (/^[\s\p{Cf}]*[=+@\-＝＋－＠]/u.test(text) || /^[\t\r\n]/.test(raw))
    text = "'" + text;
  return /[",;]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text;
}
export function csvRow(cells: Parameters<typeof csvCell>[0][]) {
  return cells.map(csvCell).join(",");
}
