export type Budget = { min: number; max: number; currency: string };
export function warnings(
  group: Budget,
  people: { name: string; budget: Budget }[],
) {
  const messages: string[] = [];
  const currencies = new Set([
    group.currency,
    ...people.map((p) => p.budget.currency),
  ]);
  if (currencies.size > 1)
    messages.push(
      "Different currencies. Compare separately, no conversion applied.",
    );
  const mid = (b: Budget) => (b.min + b.max) / 2;
  for (const c of currencies) {
    const same = people.filter((p) => p.budget.currency === c);
    const sorted = same.map((p) => mid(p.budget)).sort((a, b) => a - b);
    const median =
      (sorted[Math.floor(sorted.length / 2)] +
        sorted[Math.floor((sorted.length - 1) / 2)]) /
      2;
    for (const p of same)
      if (
        [median, ...(group.currency === c ? [mid(group)] : [])].some(
          (m) => mid(p.budget) > 2 * m || mid(p.budget) < m / 2,
        )
      )
        messages.push(
          p.name + "’s budget is far from the group or median in " + c + ".",
        );
  }
  return messages;
}
