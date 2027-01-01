export function productionOrigin(value?: string) {
  if (!value?.trim()) return undefined;
  const url = new URL(value);
  if (
    url.protocol !== "https:" ||
    url.pathname !== "/" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    /^(localhost|127\.|\[::1\])/.test(url.hostname)
  )
    throw Error(
      "NEXT_PUBLIC_SITE_URL must be a public HTTPS origin with no path, credentials or parameters.",
    );
  return url.origin;
}
export const origin = productionOrigin(process.env.NEXT_PUBLIC_SITE_URL);
export function locationPath(id: string) {
  return "/location/" + encodeURIComponent(id);
}

export function localized(path: string, es: boolean) {
  return es ? (path === "/" ? "/es" : "/es" + path) : path;
}

export function languageUrls(base: string, path: string) {
  return {
    en: base + path,
    es: base + localized(path, true),
    "x-default": base + path,
  };
}
