import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const keyLength = 64;

function deriveKey(answer: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(answer, salt, keyLength, (error, key) => {
      if (error) {
        reject(error);
        return;
      }

      resolve(key);
    });
  });
}

function normalizeAnswer(answer: string): string {
  return answer.normalize("NFKC").trim().toLowerCase();
}

export async function hashSecurityAnswer(answer: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await deriveKey(normalizeAnswer(answer), salt);
  return `${salt.toString("hex")}.${hash.toString("hex")}`;
}

export async function verifySecurityAnswer(
  answer: string,
  storedHash: string,
): Promise<boolean> {
  const [saltHex, hashHex, extra] = storedHash.split(".");

  if (
    extra !== undefined ||
    !/^[a-f0-9]{32}$/i.test(saltHex ?? "") ||
    !/^[a-f0-9]{128}$/i.test(hashHex ?? "")
  ) {
    return false;
  }

  const expected = Buffer.from(hashHex, "hex");
  const actual = await deriveKey(normalizeAnswer(answer), Buffer.from(saltHex, "hex"));
  return timingSafeEqual(actual, expected);
}
