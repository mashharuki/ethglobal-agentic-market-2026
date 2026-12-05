import { beforeAll, describe, expect, it } from "vitest";
import { createPrivyVerifier } from "../../../apps/api/src/auth/privy";

// Author login (T054): a Privy access token is an ES256 JWT. It is accepted only if it is signed by
// the app's verification key, issued by privy.io for this app, not expired, and has a Privy user id.

const APP_ID = "app-123";
const NOW = 1_800_000_000;
const b64url = (bytes: Uint8Array | string) =>
  btoa(
    typeof bytes === "string" ? bytes : Array.from(bytes, (b) => String.fromCharCode(b)).join(""),
  )
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

let keys: CryptoKeyPair;
let otherKeys: CryptoKeyPair;
let pem: string;

const pemOf = async (publicKey: CryptoKey) => {
  const der = new Uint8Array((await crypto.subtle.exportKey("spki", publicKey)) as ArrayBuffer);
  const body = btoa(Array.from(der, (b) => String.fromCharCode(b)).join(""))
    .match(/.{1,64}/g)
    ?.join("\n");
  return `-----BEGIN PUBLIC KEY-----\n${body}\n-----END PUBLIC KEY-----`;
};

async function token(
  claims: Record<string, unknown>,
  options: { key?: CryptoKey; alg?: string } = {},
): Promise<string> {
  const header = b64url(JSON.stringify({ alg: options.alg ?? "ES256", typ: "JWT" }));
  const payload = b64url(JSON.stringify(claims));
  const signature = new Uint8Array(
    await crypto.subtle.sign(
      { name: "ECDSA", hash: "SHA-256" },
      options.key ?? keys.privateKey,
      new TextEncoder().encode(`${header}.${payload}`),
    ),
  );
  return `${header}.${payload}.${b64url(signature)}`;
}

const good = { iss: "privy.io", aud: APP_ID, sub: "did:privy:abc123", exp: NOW + 3600, iat: NOW };

beforeAll(async () => {
  const gen = () =>
    crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
      "sign",
      "verify",
    ]) as Promise<CryptoKeyPair>;
  keys = await gen();
  otherKeys = await gen();
  pem = await pemOf(keys.publicKey);
});

const verifier = () =>
  createPrivyVerifier({ appId: APP_ID, verificationKeyPem: pem, now: () => NOW });

describe("Privy access token verification", () => {
  it("accepts a valid token and returns the Privy user id as the author id", async () => {
    expect(await verifier()(await token(good))).toEqual({ authorId: "did:privy:abc123" });
  });

  it("rejects a token signed by another key", async () => {
    expect(await verifier()(await token(good, { key: otherKeys.privateKey }))).toBeNull();
  });

  it("rejects a token for another app, from another issuer, or without a Privy user id", async () => {
    expect(await verifier()(await token({ ...good, aud: "other-app" }))).toBeNull();
    expect(await verifier()(await token({ ...good, iss: "evil.example" }))).toBeNull();
    expect(await verifier()(await token({ ...good, sub: "user-1" }))).toBeNull();
    expect(await verifier()(await token({ ...good, sub: undefined }))).toBeNull();
  });

  it("accepts an audience given as a list that includes this app", async () => {
    expect(await verifier()(await token({ ...good, aud: ["x", APP_ID] }))).toEqual({
      authorId: "did:privy:abc123",
    });
  });

  it("rejects an expired token, and one that has no expiry", async () => {
    expect(await verifier()(await token({ ...good, exp: NOW - 1 }))).toBeNull();
    expect(await verifier()(await token({ ...good, exp: undefined }))).toBeNull();
  });

  it("rejects a tampered payload and any algorithm other than ES256", async () => {
    const [h, , s] = (await token(good)).split(".");
    const forged = `${h}.${b64url(JSON.stringify({ ...good, sub: "did:privy:someone-else" }))}.${s}`;
    expect(await verifier()(forged)).toBeNull();
    expect(await verifier()(await token(good, { alg: "none" }))).toBeNull();
    expect(await verifier()(await token(good, { alg: "HS256" }))).toBeNull();
  });

  it("rejects garbage without throwing", async () => {
    for (const bad of [
      "",
      "a.b",
      "a.b.c",
      "not a token",
      `${"x".repeat(50)}.${"y".repeat(50)}.${"z".repeat(50)}`,
    ]) {
      expect(await verifier()(bad)).toBeNull();
    }
  });

  it("is disabled, never accepting anyone, when the app id or key is not configured", async () => {
    const none = createPrivyVerifier({ appId: "", verificationKeyPem: "", now: () => NOW });
    expect(await none(await token(good))).toBeNull();
  });
});
