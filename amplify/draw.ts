export type Pair = [string, string];

// Breadth-first alternating paths. Starting from a partial draw after one
// withdrawal, a shortest path changes the fewest surviving assignments.
function augment(
  ids: string[], blocked: Pair[], partial: Pair[], random: () => number,
): Pair[] {
  if (ids.length < 2 || new Set(ids).size !== ids.length)
    throw Error("Need at least two distinct members");
  const denied = new Set(blocked.map(p => JSON.stringify(p)));
  const match = new Map(partial);
  const owner = new Map(partial.map(([g,r]) => [r,g] as const));
  const shuffled = [...ids];
  for (let i = ids.length - 1; i > 0; --i) {
    const j = Math.floor(random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  for (const root of ids) {
    if (match.has(root)) continue;
    const queue = [root], from = new Map<string,string>();
    let free: string | undefined;
    for (let i = 0; i < queue.length && free === undefined; i++) {
      const giver = queue[i];
      for (const r of shuffled) {
        if (giver === r || from.has(r) || denied.has(JSON.stringify([giver,r]))) continue;
        from.set(r,giver);
        const next = owner.get(r);
        if (next === undefined) { free = r; break; }
        queue.push(next);
      }
    }
    if (free === undefined)
      throw Error("No valid draw. Review the exclusions and try again.");
    while (free !== undefined) {
      const giver: string = from.get(free)!;
      const previous: string | undefined = match.get(giver);
      match.set(giver,free);
      owner.set(free,giver);
      free = previous;
    }
  }
  return ids.map(g => [g,match.get(g)!]);
}

export function drawMatching(ids:string[], blocked:Pair[], random = Math.random) {
  // Prefer a cycle when possible, but the exchange allows several cycles.
  try { return drawCycle(ids,blocked,random,16); }
  catch { return augment(ids,blocked,[],random); }
}

export function drawCycle(
  members: string[],
  forbiddenPairs: Pair[],
  random = Math.random,
  attempts = 1000,
): Pair[] {
  if (members.length < 2 || new Set(members).size !== members.length)
    throw Error("Need at least two distinct members");
  const blocked = new Set(forbiddenPairs.map((p) => JSON.stringify(p)));
  for (let attempt = 0; attempt < attempts; attempt++) {
    const a = [...members];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    const pairs: Pair[] = a.map((g, i) => [g, a[(i + 1) % a.length]]);
    if (pairs.every((p) => !blocked.has(JSON.stringify(p)))) return pairs;
  }
  throw Error(
    `No cycle found in ${attempts.toLocaleString("en-US")} attempts. Review exclusions: ` +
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
    pairs: augment(
      remaining.map((p) => p[0]),
      blocked,
      remaining.filter(([, recipient]) => recipient !== leave),
      random,
    ),
    redraw: true,
  };
}
