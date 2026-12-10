import { createHmac, timingSafeEqual } from "node:crypto";
export function signApplication(reference: string, secret: string, now = Date.now()) {
  const payload = reference + "." + (now + 7 * 86400000);
  return payload + "." + createHmac("sha256", secret).update(payload).digest("hex");
}
export function readApplication(token: string, secret: string, now = Date.now()) {
  const [reference, expiry, signature] = token.split(".");
  if (!/^[0-9a-f-]{36}$/i.test(reference || "") || !/^\d+$/.test(expiry || "") || Number(expiry) < now || !/^[a-f0-9]{64}$/.test(signature || "")) return null;
  const expected = signApplication(reference, secret, Number(expiry) - 7 * 86400000).split(".")[2];
  return timingSafeEqual(Buffer.from(signature), Buffer.from(expected)) ? reference : null;
}
export function validWebhook(raw: string, timestamp: string, signature: string, secret: string) {
  if (!timestamp || !signature) return false;
  const expected = createHmac("sha256", secret).update(timestamp + raw).digest("base64");
  return signature.length === expected.length && timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
}
