import { z } from "zod";
import { randomBytes, randomUUID } from "node:crypto";
const name = z.string().trim().min(1).max(60);
export const budget = z
  .object({
    min: z.number().nonnegative(),
    max: z.number().positive().max(1e9),
    currency: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{3}$/),
  })
  .refine((b) => b.min <= b.max, "Minimum exceeds maximum");
export const create = z.object({
  name,
  budget,
  revealAt: z.number().int().positive().max(8640000000000000),
});
export function newGroup(owner: string, input: z.infer<typeof create>) {
  if (input.revealAt <= Date.now()) throw Error("Choose a future reveal time");
  return {
    ...input,
    owner,
    id: randomUUID(),
    code: randomBytes(8).toString("hex").toUpperCase(),
    version: 0,
    open: false,
  };
}
export const wishlist = z.array(z.string().trim().min(1).max(100)).min(3).max(5);
export const member = z.object({
  name,
  budget,
  wishlist,
});
export type Member = z.infer<typeof member> & { id: string };
export function roster(ms: Member[]) {
  return ms.map(({ id, name, budget, wishlist }) => ({
    id,
    name,
    budget,
    filled: wishlist.length >= 3,
  }));
}
export const unlocked = (open: boolean, at: number, now = Date.now()) =>
  open && now >= at;
