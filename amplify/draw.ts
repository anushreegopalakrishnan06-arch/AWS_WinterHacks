export type Pair = [string, string];
export function drawCycle(
  members: string[],
  forbiddenPairs: Pair[],
  random = Math.random,
): Pair[] {
  if (members.length < 2 || new Set(members).size !== members.length)
    throw Error("Need at least two distinct members");
  const blocked = new Set(forbiddenPairs.map((p) => JSON.stringify(p)));
  for (let attempt = 0; attempt < 1000; attempt++) {
    const a = [...members];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    const pairs: Pair[] = a.map((g, i) => [g, a[(i + 1) % a.length]]);
    if (pairs.every((p) => !blocked.has(JSON.stringify(p)))) return pairs;
  }
  throw Error(
    "No cycle found in 1,000 attempts. Review exclusions: " +
      forbiddenPairs.map((p) => p.join(" → ")).join(", "),
  );
}
export function splice(
  pairs: Pair[],
  leave: string,
  blocked: Pair[],
  random = Math.random,
) {
  const g = pairs.find((p) => p[1] === leave)![0],
    r = new Map(pairs).get(leave)!;
  const remaining = pairs.filter(([a]) => a !== leave);
  const ok = (a: string, b: string) =>
    a !== b && !blocked.some(([x, y]) => x === a && y === b);
  function replace(target: string, x?: string) {
    return {
      pairs: remaining.map<Pair>(([a, b]) => [
        a,
        a === g ? target : a === x ? r : b,
      ]),
      redraw: false,
    };
  }
  if (ok(g, r)) return replace(r);
  for (const [x, y] of remaining)
    if (x !== g && ok(g, y) && ok(x, r)) return replace(y, x);
  return {
    pairs: drawCycle(
      remaining.map((p) => p[0]),
      blocked,
      random,
    ),
    redraw: true,
  };
}
