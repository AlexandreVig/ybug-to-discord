import { timingSafeEqual } from "node:crypto";

const HEADER_RE = /^sha256=([a-f0-9]{64})$/i;

export function verifySignature(
  rawBody: string,
  header: string | null | undefined,
  secret: string,
): boolean {
  if (!header) return false;
  const match = HEADER_RE.exec(header.trim());
  if (!match) return false;

  const provided = Buffer.from(match[1]!.toLowerCase(), "hex");

  const hasher = new Bun.CryptoHasher("sha256", secret);
  hasher.update(rawBody, "utf8");
  const expected = hasher.digest();

  if (provided.length !== expected.length) return false;
  return timingSafeEqual(provided, expected);
}
