import { test, expect } from "vitest";
import { identity } from "./amplify/identity";
test("rejects anonymous and ID tokens", () => {
  expect(identity.safeParse({}).success).toBe(false);
  expect(
    identity.safeParse({ sub: crypto.randomUUID(), token_use: "id" }).success,
  ).toBe(false);
  expect(
    identity.parse({ sub: crypto.randomUUID(), token_use: "access" }),
  ).toBeTruthy();
});
import { newGroup, create, budget } from "./amplify/model";
const money = { min: 10, max: 20, currency: "USD" };
const group = () =>
  newGroup(
    "host",
    create.parse({
      name: "Friends",
      budget: money,
      revealAt: Date.now() + 60000,
    }),
  );
test("unique invites and valid ranges", () => {
  expect(group().code).not.toBe(group().code);
  expect(budget.safeParse({ ...money, min: 21 }).success).toBe(false);
  expect(() => newGroup("host", { ...group(), revealAt: 1 })).toThrow();
});
import { member, roster } from "./amplify/model";
test("wishlist length and organizer projection", () => {
  const m = { id: "a", name: "A", budget: money, wishlist: ["a", "b", "c"] };
  expect(member.safeParse({ ...m, wishlist: ["a"] }).success).toBe(false);
  expect(member.safeParse({ ...m, wishlist: Array(6).fill("a") }).success).toBe(
    false,
  );
  expect(roster([m])[0]).not.toHaveProperty("wishlist");
});
import { drawCycle } from "./amplify/draw";
test("retry, unique givers and receivers, no self or blocked edge", () => {
  let calls = 0;
  const a = ["a", "b", "c"];
  const pairs = drawCycle(a, [["a", "b"]], () => (++calls === 3 ? 0 : 0.99));
  expect(calls).toBe(4);
  for (const i of [0, 1]) expect(pairs.map((p) => p[i]).sort()).toEqual(a);
  expect(pairs.every(([g, r]) => g !== r)).toBe(true);
  expect(pairs).not.toContainEqual(["a", "b"]);
});
test("bounded failure", () => {
  let n = 0;
  expect(() =>
    drawCycle(["a", "b"], [["a", "b"]], () => {
      n++;
      return 0;
    }, 25),
  ).toThrow("25 attempts");
  expect(n).toBe(25);
  n = 0;
  expect(() =>
    drawCycle(["a", "b"], [["a", "b"]], () => {
      n++;
      return 0;
    }),
  ).toThrow("a → b");
  expect(n).toBe(1000);
  expect(() => drawCycle(["a"], [])).toThrow();
});
import { splice } from "./amplify/draw";
const ring = drawCycle(["a", "b", "c", "d", "e", "f"], [], () => 0.99);
test("direct splice", () =>
  expect(splice(ring, "b", []).pairs).toEqual([["a", "c"], ...ring.slice(2)]));
test("skip forbidden alternative", () => {
  expect(
    splice(ring, "b", [
      ["a", "c"],
      ["a", "e"],
    ]).pairs,
  ).toEqual([
    ["a", "f"],
    ["c", "d"],
    ["d", "e"],
    ["e", "c"],
    ["f", "a"],
  ]);
});
test("redraw when no local change works", () => {
  const result = splice(
    drawCycle(["a", "b", "c", "d"], [], () => 0.99),
    "b",
    [["a", "c"]],
    () => 0.6,
  );
  expect(result.redraw).toBe(true);
  expect(result.pairs).not.toContainEqual(["a", "c"]);
});
import { seal, unseal } from "./amplify/seal";
import type { KMSClient } from "@aws-sdk/client-kms";
test("mock KMS round trip and substitution rejection", async () => {
  const kms = {
    send: async () => ({
      Plaintext: Buffer.alloc(32, 4),
      CiphertextBlob: Buffer.from("wrapped"),
    }),
  } as unknown as KMSClient;
  const v = await seal("group", ring, kms);
  expect(await unseal("group", v, ["a"], kms)).toEqual([["a", "b"]]);
  v.boxes.a = v.boxes.b;
  await expect(unseal("group", v, ["a"], kms)).rejects.toThrow();
});
import { unlocked } from "./amplify/model";
test("server clock and scheduler must both allow reveal", () => {
  expect(unlocked(true, 10, 9)).toBe(false);
  expect(unlocked(false, 10, 11)).toBe(false);
  expect(unlocked(true, 10, 10)).toBe(true);
});
import { warnings } from "./src/budget";
test("budget outlier and no cross-currency comparison", () => {
  expect(
    warnings(money, [{ name: "A", budget: { ...money, max: 100 } }])[0],
  ).toContain("A’s");
  expect(
    warnings(money, [
      { name: "B", budget: { ...money, max: 100, currency: "JPY" } },
    ]),
  ).toHaveLength(1);
});
