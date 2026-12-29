import type { Site } from "./water.ts";
export type Point = [number, number];
export function miles(a: Point, b: Point) {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((a[1] - b[1]) * rad) / 2) ** 2 +
    Math.cos(a[1] * rad) *
      Math.cos(b[1] * rad) *
      Math.sin(((a[0] - b[0]) * rad) / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.sqrt(Math.min(1, h)));
}
export function searchSites(sites: Site[], query: string, origin?: Point) {
  const words = query.toLowerCase().trim().split(/\s+/);
  const matches = sites.filter((s) => {
    const haystack = [s.name, s.address, s.directions].join(" ").toLowerCase();
    return words.every((word) => haystack.includes(word));
  });
  return origin
    ? matches.sort(
        (a, b) => miles(origin, a.coordinates) - miles(origin, b.coordinates),
      )
    : matches;
}
