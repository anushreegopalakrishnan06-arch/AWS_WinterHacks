import { randomBytes, createCipheriv, createDecipheriv } from "node:crypto";
import {
  KMSClient,
  GenerateDataKeyCommand,
  DecryptCommand,
} from "@aws-sdk/client-kms";
import type { Pair } from "./draw";
const client = new KMSClient({});
const context = (group: string) => ({
  KeyId: process.env.KEY_ARN,
  EncryptionContext: { group },
});
export async function seal(group: string, pairs: Pair[], kms = client) {
  const { Plaintext: key, CiphertextBlob: wrapped } = await kms.send(
    new GenerateDataKeyCommand({ ...context(group), KeySpec: "AES_256" }),
  );
  if (!key || !wrapped) throw Error("Missing key");
  try {
    const boxes = Object.fromEntries(
      [...pairs]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([giver, id]) => {
          const iv = randomBytes(12),
            cipher = createCipheriv("aes-256-gcm", key, iv);
          cipher.setAAD(Buffer.from(group + ":" + giver));
          return [
            giver,
            Buffer.concat([
              iv,
              cipher.update(id),
              cipher.final(),
              cipher.getAuthTag(),
            ]).toString("base64"),
          ];
        }),
    );
    return { wrapped, boxes };
  } finally {
    key.fill(0);
  }
}
export type Vault = Awaited<ReturnType<typeof seal>>;
export async function unseal(
  group: string,
  v: Vault,
  givers: string[],
  kms = client,
): Promise<Pair[]> {
  const { Plaintext: key } = await kms.send(
    new DecryptCommand({ ...context(group), CiphertextBlob: v.wrapped }),
  );
  if (!key) throw Error("Missing key");
  try {
    return givers.map<Pair>((giver) => {
      const data = Buffer.from(v.boxes[giver], "base64");
      const cipher = createDecipheriv("aes-256-gcm", key, data.subarray(0, 12));
      cipher.setAAD(Buffer.from(group + ":" + giver));
      cipher.setAuthTag(data.subarray(-16));
      return [
        giver,
        Buffer.concat([
          cipher.update(data.subarray(12, -16)),
          cipher.final(),
        ]).toString(),
      ];
    });
  } finally {
    key.fill(0);
  }
}
