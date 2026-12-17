import { z } from "zod";
export const identity = z.object({
  sub: z.string().uuid(),
  token_use: z.literal("access"),
});
