import "server-only";

import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const keyLength = 64;

export function hashTransactionPin(pin: string) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(pin, salt, keyLength).toString("hex");
  return `scrypt$${salt}$${hash}`;
}

export function verifyTransactionPin(pin: string, stored: string | null | undefined) {
  if (!stored) return false;
  const [algorithm, salt, hashHex] = stored.split("$");
  if (algorithm !== "scrypt" || !salt || !hashHex) return false;
  const actual = scryptSync(pin, salt, keyLength);
  const expected = Buffer.from(hashHex, "hex");
  return expected.length === actual.length && timingSafeEqual(actual, expected);
}

export function isValidTransactionPin(pin: unknown): pin is string {
  return typeof pin === "string" && /^\d{4,8}$/.test(pin);
}
