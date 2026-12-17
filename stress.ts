import assert from "node:assert/strict";
import { drawCycle, type Pair } from "./amplify/draw.ts";
for (let i = 0; i < 1000; i++) {
  const a = Array.from({ length: 3 + Math.floor(Math.random() * 10) }, (_, j) =>
    String(j),
  );
  const blocked: Pair[] = [];
  for (const [j, g] of a.entries())
    for (const r of a)
      if (g !== r && a[(j + 1) % a.length] !== r && Math.random() < 0.2)
        blocked.push([g, r]);
  const pairs = drawCycle(a, blocked);
  for (const k of [0, 1])
    assert.deepEqual(pairs.map((p) => p[k]).sort(), [...a].sort());
  pairs.forEach(([g, r], j) => {
    assert(
      g !== r &&
        r === pairs[(j + 1) % a.length][0] &&
        !blocked.some(([x, y]) => x === g && y === r),
    );
  });
}
console.log("1000 cycles passed");
