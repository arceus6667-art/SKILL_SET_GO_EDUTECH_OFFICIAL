import { createHmac, timingSafeEqual } from "node:crypto";

export function verifyCashfreeSignature(raw: string, timestamp: string | null, signature: string | null, secret: string) {
  if (!timestamp || !/^\d{10,16}$/.test(timestamp) || !signature || !/^[\w+/]{43}=$/.test(signature)) return false;
  const expected = createHmac("sha256", secret).update(timestamp).update(raw).digest();
  const received = Buffer.from(signature, "base64");
  return received.length === expected.length && timingSafeEqual(received, expected);
}
