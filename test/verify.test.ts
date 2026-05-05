import { describe, expect, test } from "bun:test";
import { createHmac } from "node:crypto";
import { verifySignature } from "../src/verify.ts";

const SECRET = "test-secret-with-at-least-16-chars";

function sign(body: string, secret = SECRET): string {
  return "sha256=" + createHmac("sha256", secret).update(body).digest("hex");
}

describe("verifySignature", () => {
  test("accepts a valid signature", () => {
    const body = '{"hello":"world"}';
    expect(verifySignature(body, sign(body), SECRET)).toBe(true);
  });

  test("rejects a tampered body", () => {
    const body = '{"hello":"world"}';
    const header = sign(body);
    expect(verifySignature(body + "x", header, SECRET)).toBe(false);
  });

  test("rejects a wrong secret", () => {
    const body = '{"hello":"world"}';
    expect(verifySignature(body, sign(body, "other-secret-that-is-long"), SECRET)).toBe(false);
  });

  test("rejects a missing header", () => {
    expect(verifySignature("{}", null, SECRET)).toBe(false);
    expect(verifySignature("{}", undefined, SECRET)).toBe(false);
    expect(verifySignature("{}", "", SECRET)).toBe(false);
  });

  test("rejects a malformed header", () => {
    expect(verifySignature("{}", "sha1=abcd", SECRET)).toBe(false);
    expect(verifySignature("{}", "sha256=zzzz", SECRET)).toBe(false);
    expect(verifySignature("{}", "sha256=", SECRET)).toBe(false);
    expect(verifySignature("{}", "deadbeef", SECRET)).toBe(false);
  });

  test("is case-insensitive on the hex digest", () => {
    const body = '{"a":1}';
    const upper = sign(body).toUpperCase().replace("SHA256=", "sha256=");
    expect(verifySignature(body, upper, SECRET)).toBe(true);
  });
});
