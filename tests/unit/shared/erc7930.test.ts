import { describe, expect, it } from "vitest";
import {
  agentRegistrationKey,
  coinTypeForEvmChain,
  decodeInteropAddress,
  decodePaymentPreference,
  encodeEvmInteropAddress,
  InteropAddressError,
} from "../../../packages/shared/src/index";

const HEDERA_REGISTRY = "0x8004A818BFB912233c491871b3d84c89A494BD9e";
// USDC on Hedera Testnet (chain 296): 0.0.429274 = 0x68cda
const HEDERA_USDC = "0x0000000000000000000000000000000000068cda";
// ENSIP-31 page examples
const USDC_ETHEREUM = "0x00010000010114a0b86991c6218b36c1d19d4a2e9eb0ce3606eb48";
const USDC_BASE = "0x0001000002210514833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const NATIVE_ETH = "0x00010000010100";

describe("coinTypeForEvmChain (ENSIP-11)", () => {
  it("is never negative: 0x80000000 | chainId computed with BigInt", () => {
    expect(coinTypeForEvmChain(296)).toBe(0x80000128n);
    expect(coinTypeForEvmChain(296n)).toBe(0x80000128n);
    expect(coinTypeForEvmChain(1)).toBe(0x80000001n);
    expect(coinTypeForEvmChain(11155111)).toBeGreaterThan(0n);
  });

  it("shows why a JS number would be wrong (bitwise OR goes negative)", () => {
    expect(0x80000000 | 296).toBeLessThan(0);
  });
});

describe("ERC-7930 encoding", () => {
  it("encodes the Hedera registry the way the ENSIP-25 key expects (lowercase)", () => {
    expect(encodeEvmInteropAddress(296, HEDERA_REGISTRY)).toBe(
      "0x00010000020128148004a818bfb912233c491871b3d84c89a494bd9e",
    );
  });

  it("round-trips through decode", () => {
    const decoded = decodeInteropAddress(encodeEvmInteropAddress(296, HEDERA_REGISTRY));
    expect(decoded).toMatchObject({ version: 1, chainType: 0, chainId: 296 });
    expect(decoded.address?.toLowerCase()).toBe(HEDERA_REGISTRY.toLowerCase());
  });

  it("uses the shortest chain reference (chain 1 -> one byte, chain 8453 -> two bytes)", () => {
    expect(encodeEvmInteropAddress(1, "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48")).toBe(
      USDC_ETHEREUM,
    );
    expect(encodeEvmInteropAddress(8453, "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913")).toBe(
      USDC_BASE,
    );
  });

  it("rejects an invalid chain id", () => {
    expect(() => encodeEvmInteropAddress(0, HEDERA_REGISTRY)).toThrow(InteropAddressError);
  });
});

describe("ERC-7930 decoding", () => {
  it("decodes a native asset as a chain identifier with no address", () => {
    expect(decodeInteropAddress(NATIVE_ETH)).toMatchObject({ chainId: 1, address: null });
  });

  it("rejects truncated input, trailing bytes and wrong versions", () => {
    expect(() => decodeInteropAddress("0x000100000101")).toThrow(InteropAddressError);
    expect(() => decodeInteropAddress(`${NATIVE_ETH}00`)).toThrow(InteropAddressError);
    expect(() => decodeInteropAddress("0x00020000010100")).toThrow(InteropAddressError);
  });

  it("rejects an EVM address that is not 20 bytes", () => {
    // address length 1 / 2 bytes on an EVM chain
    expect(() => decodeInteropAddress("0x0001000001010100")).toThrow(InteropAddressError);
    expect(() => decodeInteropAddress("0x000100000101021234")).toThrow(InteropAddressError);
  });
});

describe("payment-preference (ENSIP-31)", () => {
  it("decodes the concatenated example from the specification", () => {
    const entries = decodePaymentPreference(
      `${USDC_ETHEREUM}${USDC_BASE.slice(2)}${NATIVE_ETH.slice(2)}`,
    );
    expect(entries.map((e) => e.chainId)).toEqual([1, 8453, 1]);
    expect(entries[2]?.address).toBeNull();
  });

  it("decodes USDC on Hedera Testnet as chain 296 with the token address", () => {
    const [entry] = decodePaymentPreference(encodeEvmInteropAddress(296, HEDERA_USDC));
    expect(entry?.chainId).toBe(296);
    expect(entry?.address?.toLowerCase()).toBe(HEDERA_USDC);
  });

  it("treats an empty record as no entries", () => {
    expect(decodePaymentPreference("0x")).toEqual([]);
  });

  it("rejects the whole record when any entry is malformed", () => {
    expect(() => decodePaymentPreference(`${USDC_ETHEREUM}${USDC_BASE.slice(2, -4)}`)).toThrow(
      InteropAddressError,
    );
  });
});

describe("ENSIP-25 key", () => {
  it("builds the agent-registration key with a lowercase registry", () => {
    expect(agentRegistrationKey(encodeEvmInteropAddress(296, HEDERA_REGISTRY), 234n)).toBe(
      "agent-registration[0x00010000020128148004a818bfb912233c491871b3d84c89a494bd9e][234]",
    );
  });

  it("rejects agent ids that contain brackets", () => {
    expect(() => agentRegistrationKey("0x00", "1]")).toThrow(InteropAddressError);
  });
});
