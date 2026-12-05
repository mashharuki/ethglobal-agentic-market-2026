import type { AuthorVerifier } from "./author";

// Verifies a Privy access token (research R-11): an ES256 JWT signed with the app's verification key
// (the public key from the Privy dashboard). Done with WebCrypto, so it needs no dependency and runs
// on Workers. A token is accepted only if the signature is valid, the issuer is privy.io, the
// audience includes this app, it has not expired, and it names a Privy user. The user id (the
// token's `sub`) is the author id.

const textDecoder = new TextDecoder();

function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  const padded = value
    .replace(/-/g, "+")
    .replace(/_/g, "/")
    .padEnd(Math.ceil(value.length / 4) * 4, "=");
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
}

function pemToDer(pem: string): Uint8Array<ArrayBuffer> {
  const body = pem.replace(/-----[A-Z ]+-----/g, "").replace(/\s+/g, "");
  return Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

export function createPrivyVerifier(options: {
  appId: string;
  verificationKeyPem: string;
  now?: () => number;
}): AuthorVerifier {
  const { appId, verificationKeyPem } = options;
  const now = options.now ?? (() => Math.floor(Date.now() / 1000));
  let key: Promise<CryptoKey> | null = null;
  const verificationKey = () => {
    key ??= crypto.subtle.importKey(
      "spki",
      pemToDer(verificationKeyPem),
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"],
    );
    return key;
  };

  return async (token) => {
    if (appId === "" || verificationKeyPem === "") return null;
    try {
      const parts = token.split(".");
      if (parts.length !== 3) return null;
      const [headerPart = "", payloadPart = "", signaturePart = ""] = parts;
      const header: unknown = JSON.parse(textDecoder.decode(base64UrlToBytes(headerPart)));
      if (!isRecord(header) || header.alg !== "ES256") return null;
      const valid = await crypto.subtle.verify(
        { name: "ECDSA", hash: "SHA-256" },
        await verificationKey(),
        base64UrlToBytes(signaturePart),
        new TextEncoder().encode(`${headerPart}.${payloadPart}`),
      );
      if (!valid) return null;
      const claims: unknown = JSON.parse(textDecoder.decode(base64UrlToBytes(payloadPart)));
      if (!isRecord(claims)) return null;
      const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
      if (
        claims.iss !== "privy.io" ||
        !audience.includes(appId) ||
        typeof claims.exp !== "number" ||
        claims.exp <= now() ||
        typeof claims.sub !== "string" ||
        !claims.sub.startsWith("did:privy:")
      ) {
        return null;
      }
      return { authorId: claims.sub };
    } catch {
      return null;
    }
  };
}
