import { createHash, randomBytes } from "node:crypto";

const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function randomCode(length: number, prefix = ""): string {
  const bytes = randomBytes(length);
  let value = prefix;

  for (let index = 0; index < length; index += 1) {
    value += alphabet[bytes[index] % alphabet.length];
  }

  return value;
}

export function bookingReference(): string {
  return randomCode(6, "TG-");
}

export function orderNumber(): string {
  return randomCode(6, "POS-");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function newRefreshToken(): string {
  return randomBytes(48).toString("base64url");
}
