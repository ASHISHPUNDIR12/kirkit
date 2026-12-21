import { createHmac } from "node:crypto";

// India is the default for unprefixed ten-digit numbers. Other countries use +country code.
export function normalizePhone(value: string): string | null {
  let phone = value.trim().replace(/[\s().-]/g, '');
  if (phone.startsWith('00')) phone = '+' + phone.slice(2);
  if (/^91\d{10}$/.test(phone)) phone = '+' + phone;
  if (/^0\d{10}$/.test(phone)) phone = '+91' + phone.slice(1);
  if (/^\d{10}$/.test(phone)) phone = '+91' + phone;
  return /^\+[1-9]\d{7,14}$/.test(phone) ? phone : null;
}

export class PlayerIdentityUnavailable extends Error {}

export function phoneKey(phone: string): string {
  const secret = process.env.PLAYER_IDENTITY_SECRET;
  if (!secret || Buffer.byteLength(secret) < 32) throw new PlayerIdentityUnavailable("Player identity is not configured on the server.");
  return createHmac("sha256", secret).update(phone).digest("hex");
}

export function emailKey(email: string): string {
  return phoneKey(`email:${email}`);
}
