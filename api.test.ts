import { test, expect, vi } from "vitest";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { KMSClient } from "@aws-sdk/client-kms";
import { handler } from "./amplify/api";
test("host and four members, sealed reveal, private views and direct removal", async () => {
  const rows = new Map();
  vi.spyOn(DynamoDBDocumentClient.prototype, "send").mockImplementation(
    async (c: any) => {
      const q = c.input;
      if (q.Key) return { Item: structuredClone(rows.get(q.Key.pk)) };
      for (const t of q.TransactItems) {
        if (
          t.Put?.ExpressionAttributeValues &&
          rows.get(t.Put.Item.pk).version !==
            t.Put.ExpressionAttributeValues[":v"]
        )
          throw Object.assign(new Error(), {
            name: "TransactionCanceledException",
          });
        if (t.Put) rows.set(t.Put.Item.pk, structuredClone(t.Put.Item));
        else rows.delete(t.Delete.Key.pk);
      }
      return {};
    },
  );
  vi.spyOn(KMSClient.prototype, "send").mockImplementation(async () => ({
    Plaintext: Buffer.alloc(32, 2),
    CiphertextBlob: Buffer.from("mock"),
  }));
  const [host, ...friends] = Array.from({ length: 5 }, () =>
    crypto.randomUUID(),
  );
  async function call(sub: string, op: string, data: object) {
    const reply = await handler({
      requestContext: {
        authorizer: { jwt: { claims: { sub, token_use: "access" } } },
      },
      body: JSON.stringify({ op, ...data }),
    });
    return JSON.parse(reply.body);
  }
  const budget = { min: 1, max: 10, currency: "USD" };
  const { id } = await call(host, "create", {
    input: { budget, name: "Test", revealAt: Date.now() + 60000 },
  });
  const { code } = await call(host, "view", { id });
  for (const [i, user] of friends.entries())
    expect(
      await call(user, "join", {
        code,
        input: {
          name: "Friend " + i,
          budget,
          wishlist: ["private " + i, "hat", "book"],
        },
      }),
    ).toEqual({ id });
  expect(
    await call(host, "draw", { id, blocked: [[friends[0], friends[1]]] }),
  ).toEqual({ id });
  expect(await call(friends[0], "draw", { id, blocked: [] })).toHaveProperty(
    "error",
  );
  expect(await call(friends[0], "reveal", { id })).toHaveProperty("error");
  const g = rows.get("G#" + id);
  g.open = true;
  g.revealAt = 1;
  expect(await call(host, "reveal", { id })).toHaveProperty("error");
  expect(await call(friends[0], "view", { id })).not.toHaveProperty("roster");
  const matches = () =>
    Promise.all(friends.map((u) => call(u, "reveal", { id })));
  const before = await matches();
  expect(before[0].name).not.toBe("Friend 1");
  expect(new Set(before.map((x) => x.name)).size).toBe(4);
  const status = await call(host, "view", { id });
  expect(status.seen).toBe(4);
  expect(JSON.stringify(status)).not.toContain("private");
  const buyer = friends[before.findIndex(m => m.name === "Friend 0")];
  const purchase = async (purchased: boolean, version: number) =>
    call(buyer,"purchase",{id,purchased,version});
  expect(await purchase(true,status.version-1)).toHaveProperty("error");
  expect(await purchase(true,status.version)).toEqual({id});
  expect(await call(host,"remove",{id,target:friends[0]})).toHaveProperty("error");
  expect(await call(buyer,"reveal",{id})).toEqual(before[friends.indexOf(buyer)]);
  const refreshed = await call(buyer,"view",{id});
  expect(refreshed.purchased).toBe(true);
  expect(await purchase(false,refreshed.version)).toEqual({id});
  expect(await call(host, "remove", { id, target: friends[0] })).toEqual({
    id,
  });
  const after = await matches();
  expect(after[0]).toHaveProperty("error");
  expect(after.filter((m, i) => i && m.name !== before[i].name)).toHaveLength(
    1,
  );
  vi.restoreAllMocks();
});

test("wishlist update, code rotation, matchChanged alert and self-leave", async () => {
  const rows = new Map();
  vi.spyOn(DynamoDBDocumentClient.prototype, "send").mockImplementation(
    async (c: any) => {
      const q = c.input;
      if (q.Key) return { Item: structuredClone(rows.get(q.Key.pk)) };
      for (const t of q.TransactItems) {
        if (
          t.Put?.ExpressionAttributeValues &&
          rows.get(t.Put.Item.pk).version !==
            t.Put.ExpressionAttributeValues[":v"]
        )
          throw Object.assign(new Error(), {
            name: "TransactionCanceledException",
          });
        if (t.Put) rows.set(t.Put.Item.pk, structuredClone(t.Put.Item));
        else rows.delete(t.Delete.Key.pk);
      }
      return {};
    },
  );
  vi.spyOn(KMSClient.prototype, "send").mockImplementation(async () => ({
    Plaintext: Buffer.alloc(32, 7),
    CiphertextBlob: Buffer.from("mock"),
  }));
  const [host, ...friends] = Array.from({ length: 5 }, () =>
    crypto.randomUUID(),
  );
  async function call(sub: string, op: string, data: object) {
    const reply = await handler({
      requestContext: {
        authorizer: { jwt: { claims: { sub, token_use: "access" } } },
      },
      body: JSON.stringify({ op, ...data }),
    });
    return { status: reply.statusCode, body: JSON.parse(reply.body) };
  }
  const budget = { min: 200, max: 600, currency: "INR" };
  const { body: { id } } = await call(host, "create", {
    input: { budget, name: "Campus Santa", revealAt: Date.now() + 60000 },
  });
  const oldCode = (await call(host, "view", { id })).body.code;
  const rotated = await call(host, "rotateCode", { id });
  expect(rotated.status).toBe(200);
  expect(rotated.body.code).not.toBe(oldCode);
  // Old code must no longer work.
  expect(
    (
      await call(friends[0], "join", {
        code: oldCode,
        input: { name: "F0", budget, wishlist: ["a", "b", "c"] },
      })
    ).status,
  ).toBe(400);
  // Non-host cannot rotate.
  const joinRes = await call(friends[0], "join", {
    code: rotated.body.code,
    input: { name: "F0", budget, wishlist: ["old1", "old2", "old3"] },
  });
  expect(joinRes.status).toBe(200);
  expect((await call(friends[0], "rotateCode", { id })).status).toBe(400);
  for (const [i, user] of friends.slice(1).entries()) {
    expect(
      (
        await call(user, "join", {
          code: rotated.body.code,
          input: {
            name: "F" + (i + 1),
            budget,
            wishlist: ["w1-" + (i + 1), "w2", "w3"],
          },
        })
      ).status,
    ).toBe(200);
  }
  // Update own wishlist and ensure privacy isolation.
  expect(
    (
      await call(friends[0], "wishlist", {
        id,
        wishlist: ["new1", "new2", "new3"],
      })
    ).status,
  ).toBe(200);
  expect((await call(friends[0], "view", { id })).body.myWishlist).toEqual([
    "new1",
    "new2",
    "new3",
  ]);
  const hostView = (await call(host, "view", { id })).body;
  expect(JSON.stringify(hostView)).not.toContain("new1");
  expect(hostView).not.toHaveProperty("myWishlist");

  // Duplicate exclusions are deduplicated before draw and visible to host.
  const dup: [string, string] = [friends[0], friends[1]];
  expect((await call(host, "draw", { id, blocked: [dup, dup] })).status).toBe(
    200,
  );
  expect((await call(host, "view", { id })).body.blocked).toEqual([dup]);
  expect((await call(friends[0], "view", { id })).body).not.toHaveProperty(
    "blocked",
  );
  // Cannot rotate code after draw.
  expect((await call(host, "rotateCode", { id })).status).toBe(400);

  // Unlock and reveal all.
  const g = rows.get("G#" + id);
  g.open = true;
  g.revealAt = 1;
  const before = await Promise.all(
    friends.map(async (u) => (await call(u, "reveal", { id })).body),
  );
  // Updated wishlist is delivered to the assigned Santa.
  expect(before.find((m) => m.name === "F0")?.wishlist).toEqual([
    "new1",
    "new2",
    "new3",
  ]);

  // Host cannot leave; participant can leave cleanly.
  expect((await call(host, "leave", { id })).status).toBe(400);
  const leaver = friends[0];
  const affected = friends[before.findIndex((m) => m.name === "F0")];
  const leaveRes = await call(leaver, "leave", { id });
  expect(leaveRes.status).toBe(200);
  expect(leaveRes.body.left).toBe(true);
  expect((await call(leaver, "view", { id })).status).toBe(400);

  // Affected giver sees matchChanged=true and hasRevealed=false until re-reveal.
  const affectedView = (await call(affected, "view", { id })).body;
  expect(affectedView.hasRevealed).toBe(false);
  expect(affectedView.matchChanged).toBe(true);
  const reRevealed = await call(affected, "reveal", { id });
  expect(reRevealed.status).toBe(200);
  expect(reRevealed.body.name).not.toBe("F0");
  const afterView = (await call(affected, "view", { id })).body;
  expect(afterView.hasRevealed).toBe(true);
  expect(afterView.matchChanged).toBe(false);
  vi.restoreAllMocks();
});
