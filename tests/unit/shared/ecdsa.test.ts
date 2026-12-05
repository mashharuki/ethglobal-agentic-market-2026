import { describe, expect, it } from "vitest";
import { verifyHederaEcdsa } from "../../../packages/shared/src/index";

// A vector made with the real Hedera SDK (PrivateKey.fromStringECDSA(...).sign(message)) from a
// throwaway key: the SDK hashes the message with keccak256 and returns the 64-byte r||s signature.
const vector = {
  publicKey: "02e77833368fe2e051d67b1f84db22400771cf6501d923f0303ce5e44c8ea1cc79",
  message:
    "FetchDog redeem v1\narticle: a1\nversion: 1\ntransaction: 0.0.5005-1796434537-772146580\norigin: https://api.example\nnonce: abc\nexpires: 2026-12-06T00:00:00.000Z",
  signature:
    "47bd3caa36011304d3bf265a93ae2c6823715efb00c99933e009a5337d1fabfe49f6a9d49888b13d1ee258765e0c4b28a916f61b7c35da78e93816db58a12a4e",
};
const OTHER_KEY = "03ba0601454d0000000000000000000000000000000000000000000000000000ff";

describe("verifyHederaEcdsa (redeem signatures, R-08)", () => {
  it("accepts a signature made by the Hedera SDK for the account's compressed ECDSA key", async () => {
    expect(await verifyHederaEcdsa(vector)).toBe(true);
    expect(await verifyHederaEcdsa({ ...vector, signature: `0x${vector.signature}` })).toBe(true);
  });

  it("rejects a changed message, a changed signature, and another key", async () => {
    expect(await verifyHederaEcdsa({ ...vector, message: `${vector.message}x` })).toBe(false);
    const flipped = `${vector.signature.slice(0, -2)}00`;
    expect(await verifyHederaEcdsa({ ...vector, signature: flipped })).toBe(false);
    expect(await verifyHederaEcdsa({ ...vector, publicKey: OTHER_KEY })).toBe(false);
  });

  it("rejects anything that is not a 64-byte signature or a compressed key, without throwing", async () => {
    for (const signature of ["", "00", `${vector.signature}00`, "zz".repeat(64)]) {
      expect(await verifyHederaEcdsa({ ...vector, signature })).toBe(false);
    }
    expect(await verifyHederaEcdsa({ ...vector, publicKey: "04" + "00".repeat(64) })).toBe(false);
    expect(await verifyHederaEcdsa({ ...vector, publicKey: "" })).toBe(false);
  });
});
