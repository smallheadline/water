// Presentation only. An absent or malformed value must never affect access.
export function emailLanguage(value: unknown): "en" | "es" {
  return value === "es" ? "es" : "en";
}
