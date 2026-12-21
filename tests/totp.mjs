// RFC 6238 one-time codes, as an authenticator app makes them. For tests only.
import { createHmac, randomBytes } from "node:crypto";
const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export const newSecret = () =>
  Array.from(randomBytes(32), (b) => alphabet[b % 32]).join("");
/** @param {string} secret @param {number} [step] */
export function totp(secret, step = Math.floor(Date.now() / 30000)) {
  let bits = "";
  for (const c of secret) bits += alphabet.indexOf(c).toString(2).padStart(5, "0");
  const key = Buffer.from(bits.match(/.{8}/g)?.map((b) => parseInt(b, 2)) ?? []);
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac("sha1", key).update(counter).digest();
  const at = mac[19] & 15;
  return String((mac.readUInt32BE(at) & 0x7fffffff) % 1e6).padStart(6, "0");
}
