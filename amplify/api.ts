import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
  QueryCommand,
  TransactWriteCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import { z } from "zod";
import { identity } from "./identity";
import {
  unlocked,
  create,
  newGroup,
  member,
  wishlist,
  roster,
  type Member,
} from "./model";
import { drawMatching, splice, type Pair } from "./draw";
import { seal, unseal, type Vault } from "./seal";
import { randomBytes, randomInt } from "node:crypto";
const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const TableName = process.env.TABLE!;
type Group = ReturnType<typeof newGroup> & {
  pk: string;
  members: Member[];
  blocked: Pair[];
  seen: string[];
  everSeen?: string[];
  purchased?: string[];
  vault?: Vault;
  redraws: number;
};
const uuid = z.string().uuid();
const schema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("list") }),
  z.object({ op: z.literal("create"), input: create }),
  z.object({
    op: z.literal("join"),
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-F0-9]{16}$/),
    input: member,
  }),
  z.object({
    op: z.literal("draw"),
    id: uuid,
    blocked: z.array(z.tuple([uuid, uuid])).max(100),
  }),
  z.object({ op: z.literal("remove"), id: uuid, target: uuid }),
  z.object({ op: z.literal("leave"), id: uuid }),
  z.object({ op: z.literal("rotateCode"), id: uuid }),
  z.object({ op: z.literal("wishlist"), id: uuid, wishlist }),
  z.object({ op: z.literal("purchase"), id: uuid, purchased: z.boolean(), version: z.number().int() }),
  z.object({ op: z.enum(["view", "reveal"]), id: uuid }),
]);
const random = () => randomInt(2 ** 32) / 2 ** 32;
async function get(pk: string) {
  return (
    await db.send(
      new GetCommand({ TableName, Key: { pk }, ConsistentRead: true }),
    )
  ).Item;
}
const put = (Item: Record<string, unknown>) => ({
  Put: { TableName, Item, ConditionExpression: "attribute_not_exists(pk)" },
});
const link = (g: Group, userId: string) =>
  put({ pk: "U#" + userId + "#" + g.id, userId, id: g.id, name: g.name });
class Problem extends Error {}
function check(
  condition: unknown,
  message = "Access denied",
): asserts condition {
  if (!condition) throw new Problem(message);
}
async function run(user: string, q: z.infer<typeof schema>) {
  if (q.op === "list") {
    const result = await db.send(
      new QueryCommand({
        TableName,
        IndexName: "Users",
        KeyConditionExpression: "userId=:u",
        ExpressionAttributeValues: { ":u": user },
      }),
    );
    return result.Items?.map(({ id, name }) => ({ id, name })) || [];
  }
  if (q.op === "create") {
    check(q.input.revealAt > Date.now(), "Choose a future reveal time");
    const base = newGroup(user, q.input);
    const g: Group = {
      ...base,
      pk: "G#" + base.id,
      members: [],
      seen: [],
      blocked: [],
      redraws: 0,
    };
    await db.send(
      new TransactWriteCommand({
        TransactItems: [
          put(g),
          put({ pk: "J#" + g.code, id: g.id }),
          link(g, user),
        ],
      }),
    );
    return { id: g.id };
  }
  if (q.op === "join" || q.op === "draw") {
    const minute = Math.floor(Date.now() / 60000);
    await db.send(
      new UpdateCommand({
        TableName,
        Key: { pk: [q.op, user, minute].join("#") },
        UpdateExpression: "SET expires=:ttl ADD hits :one",
        ConditionExpression: "attribute_not_exists(hits) OR hits < :limit",
        ExpressionAttributeValues: {
          ":ttl": (minute + 2) * 60,
          ":one": 1,
          ":limit": q.op === "join" ? 10 : 3,
        },
      }),
    );
  }
  const id = q.op === "join" ? (await get("J#" + q.code))?.id : q.id;
  check(id, "Invalid invite code");
  const g = (await get("G#" + id)) as Group;
  check(g);
  const host = g.owner === user,
    ids = g.members.map((m) => m.id),
    active = ids.includes(user);
  check(q.op === "join" || host || active);
  const extra = [];
  let answer: unknown = { id };
  const opened = unlocked(g.open, g.revealAt);
  if (q.op === "view") {
    const hasRevealed = active && g.seen.includes(user);
    const matchChanged =
      active &&
      !!g.vault &&
      (g.everSeen?.includes(user) ?? false) &&
      !hasRevealed;
    return {
      id,
      name: g.name,
      budget: g.budget,
      revealAt: g.revealAt,
      opened,
      active,
      host,
      drawn: !!g.vault,
      count: ids.length,
      version: g.version,
      hasRevealed,
      matchChanged,
      purchased: g.purchased?.includes(user) ?? false,
      ...(active
        ? { myWishlist: g.members.find((m) => m.id === user)!.wishlist }
        : {}),
      ...(host
        ? {
            code: g.code,
            roster: roster(g.members),
            blocked: g.blocked,
            seen: g.seen.length,
            redraws: g.redraws,
          }
        : {}),
    };
  }
  if (q.op === "join") {
    check(
      !active && !g.vault && ids.length < 50,
      "Already joined, full or drawn",
    );
    check(
      !g.members.some(
        (m) => m.name.toLowerCase() === q.input.name.toLowerCase(),
      ),
      "Choose a distinct name",
    );
    g.members.push({ ...q.input, id: user });
    if (!host) extra.push(link(g, user));
  } else if (q.op === "wishlist") {
    check(active, "Join this group first");
    const me = g.members.find((m) => m.id === user)!;
    me.wishlist = q.wishlist;
  } else if (q.op === "rotateCode") {
    check(
      host && !g.vault,
      "Only the organizer can rotate the code before the draw",
    );
    const oldCode = g.code;
    const nextCode = randomBytes(8).toString("hex").toUpperCase();
    g.code = nextCode;
    extra.push(
      { Delete: { TableName, Key: { pk: "J#" + oldCode } } },
      put({ pk: "J#" + nextCode, id: g.id }),
    );
    answer = { id, code: nextCode };
  } else if (q.op === "draw") {
    check(
      host && !g.vault && ids.length >= 2,
      "Only the organizer can draw once with at least two friends",
    );
    const uniqueBlocked = [
      ...new Map(q.blocked.map((p) => [JSON.stringify(p), p] as const)).values(),
    ];
    check(
      uniqueBlocked.every(
        ([a, b]) => a !== b && ids.includes(a) && ids.includes(b),
      ),
      "Check exclusions",
    );
    g.blocked = uniqueBlocked;
    let pairs: Pair[];
    try {
      pairs = drawMatching(ids, g.blocked, random);
    } catch (e) {
      let message = String(e);
      for (const m of g.members)
        message = message.replaceAll(m.id, () => m.name);
      throw new Problem(message);
    }
    g.vault = await seal(id, pairs);
  } else if (q.op === "purchase") {
    check(active && opened && g.vault && g.seen.includes(user), "Reveal your current match first");
    check(q.version === g.version, "Exchange changed. Refresh and try again.");
    const purchases = new Set(g.purchased);
    if (q.purchased) purchases.add(user);
    else purchases.delete(user);
    g.purchased = [...purchases];
  } else if (q.op === "remove" || q.op === "leave") {
    const target = q.op === "leave" ? user : q.target;
    if (q.op === "leave") {
      check(active && !host, "Organizer cannot leave the group");
    } else {
      check(host && ids.includes(target));
    }
    g.members = g.members.filter((m) => m.id !== target);
    g.blocked = g.blocked.filter((p) => !p.includes(target));
    if (g.vault) {
      const old = await unseal(id, g.vault, ids);
      let result;
      try {
        const locked = new Set(g.purchased);
        // Derive restrictions in memory only. Never persist private edges as exclusions.
        const protectedEdges: Pair[] = [];
        for (const [giver,recipient] of old)
          if (locked.has(giver) && giver !== target)
            for (const candidate of ids)
              if (candidate !== recipient) protectedEdges.push([giver,candidate]);
        result = splice(old, target, [...g.blocked,...protectedEdges], random);
      } catch {
        throw new Problem(
          "Cannot remove without a valid remaining draw. No changes saved.",
        );
      }
      if (result.redraw) g.redraws++;
      g.purchased = g.purchased?.filter(a => a !== target) ?? [];
      const before = new Map(old);
      g.seen = g.seen.filter((a) =>
        a !== target &&
        result.pairs.some(([x, y]) => x === a && before.get(x) === y),
      );
      g.everSeen = g.everSeen?.filter((a) => a !== target);
      g.vault = await seal(id, result.pairs);
    } else {
      g.seen = g.seen.filter((a) => a !== target);
      g.everSeen = g.everSeen?.filter((a) => a !== target);
      g.purchased = g.purchased?.filter((a) => a !== target);
    }
    if (target !== g.owner)
      extra.push({
        Delete: { TableName, Key: { pk: "U#" + target + "#" + id } },
      });
    if (q.op === "leave") answer = { id, left: true };
  } else {
    check(active && opened && g.vault, "Your match is sealed");
    const [[, receiver]] = await unseal(id, g.vault, [user]);
    const { name, wishlist } = g.members.find((m) => m.id === receiver)!;
    answer = { name, wishlist };
    if (g.seen.includes(user)) return answer;
    g.seen.push(user);
    if (!g.everSeen?.includes(user)) g.everSeen = [...(g.everSeen ?? []), user];
  }
  const version = g.version++;
  await db.send(
    new TransactWriteCommand({
      TransactItems: [
        {
          Put: {
            TableName,
            Item: g,
            ConditionExpression: "#v=:v",
            ExpressionAttributeNames: { "#v": "version" },
            ExpressionAttributeValues: { ":v": version },
          },
        },
        ...extra,
      ],
    }),
  );
  return answer;
}
export async function handler(event: {
  requestContext: { authorizer: { jwt: { claims: unknown } } };
  body: string;
}) {
  const reply = (statusCode: number, data: unknown) => ({
    statusCode,
    headers: { "cache-control": "no-store" },
    body: JSON.stringify(data),
  });
  try {
    const { sub } = identity.parse(event.requestContext.authorizer.jwt.claims);
    const q = schema.parse(JSON.parse(event.body));
    for (let attempt = 0; ; attempt++) {
      try {
        return reply(200, await run(sub, q));
      } catch (e) {
        if (
          q.op !== "reveal" ||
          attempt >= 5 ||
          !(e instanceof Error) ||
          e.name !== "TransactionCanceledException"
        )
          throw e;
        await new Promise((resolve) =>
          setTimeout(resolve, random() * 40 * 2 ** attempt),
        );
      }
    }
  } catch (e) {
    if (e instanceof Problem) return reply(400, { error: e.message });
    if (e instanceof z.ZodError || e instanceof SyntaxError)
      return reply(400, {
        error: "Check your entries, currency and budget range.",
      });
    if (e instanceof Error && e.name === "ConditionalCheckFailedException")
      return reply(429, { error: "Please try again next minute." });
    return reply(409, {
      error: "Could not save or load. Refresh and try again.",
    });
  }
}
