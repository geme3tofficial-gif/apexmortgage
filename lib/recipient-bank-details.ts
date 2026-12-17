import "server-only";

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

function getEncryptionKey() {
  const configuredKey = process.env.RECIPIENT_DATA_ENCRYPTION_KEY?.trim() ?? "";
  if (!/^[\da-fA-F]{64}$/.test(configuredKey)) return null;
  return Buffer.from(configuredKey, "hex");
}

export function isRecipientDataEncryptionConfigured() {
  return getEncryptionKey() !== null;
}

export function encryptRecipientBankDetail(value: string) {
  const key = getEncryptionKey();
  if (!key) {
    throw new Error(
      "External recipient details are unavailable until RECIPIENT_DATA_ENCRYPTION_KEY is configured as 64 hexadecimal characters.",
    );
  }

  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(value, "utf8"),
    cipher.final(),
  ]);
  return [
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    encrypted.toString("base64url"),
  ].join(".");
}

export function decryptRecipientBankDetail(value: string | null) {
  if (!value) return null;
  const key = getEncryptionKey();
  if (!key) {
    throw new Error(
      "External recipient details cannot be displayed until RECIPIENT_DATA_ENCRYPTION_KEY is configured.",
    );
  }

  const [ivValue, tagValue, encryptedValue] = value.split(".");
  if (!ivValue || !tagValue || !encryptedValue) {
    throw new Error("Stored external recipient details are invalid.");
  }

  const decipher = createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(ivValue, "base64url"),
  );
  decipher.setAuthTag(Buffer.from(tagValue, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(encryptedValue, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}
