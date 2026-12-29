const levels = [
  [0, "Water Scout"],
  [5, "Pathfinder"],
  [15, "Community Explorer"],
  [30, "Water Guardian"],
  [50, "River Valley Champion"],
  [100, "Water Access Ambassador"],
] as const;
export type Category = "business" | "fountain" | "visit";
export function progression(history: Category[]) {
  let units = 0,
    fountains = 0,
    businesses = 0,
    visits = 0;
  const badges: string[] = [];
  for (const kind of history) {
    const previous = units;
    if (kind === "visit") {
      units++;
      if (++visits === 5) badges.push("Caretaker");
    } else {
      units += 2;
      if (kind === "business" && ++businesses === 1)
        badges.push("Community Builder");
      if (kind === "fountain" && ++fountains === 1) badges.push("First Drop");
      const sources = fountains + businesses;
      if (sources === 5) badges.push("Explorer");
      if (sources === 10) badges.push("Cartographer");
      if (sources === 25) badges.push("Guardian");
    }
    if (previous < 200 && units >= 200) badges.push("Century Club");
  }
  const index = levels.findLastIndex(([threshold]) => units >= threshold * 2);
  const next = levels[index + 1];
  return {
    points: units / 2,
    level: index + 1,
    title: levels[index][1],
    next,
    badges,
  };
}
