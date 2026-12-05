import { decodeFunctionData, toFunctionSelector } from "viem";
import { describe, expect, it } from "vitest";
import {
  dnsEncodeName,
  ENSV2_SEPOLIA,
  permissionedResolverAbi,
  ROLES_ALL,
  sellerRecordCalls,
  splitSellerName,
  userRegistrySalt,
} from "../../../scripts/lib/ensv2";

const REGISTRY = "0x8004A818BFB912233c491871b3d84c89A494BD9e";
const USDC = "0x0000000000000000000000000000000000068cda";
const PAY_TO = "0x326e3F24542507f2B8dc251dC7Da529C0C2B5972";

describe("seller name", () => {
  it("splits <label>.<parent>.eth and refuses anything else", () => {
    expect(splitSellerName("alice.fetchdog.eth")).toEqual({
      label: "alice",
      parent: "fetchdog",
      name: "alice.fetchdog.eth",
    });
    expect(splitSellerName("Alice.FetchDog.eth").label).toBe("alice");
    expect(() => splitSellerName("fetchdog.eth")).toThrow();
    expect(() => splitSellerName("a.b.fetchdog.eth")).toThrow();
    expect(() => splitSellerName("alice.fetchdog.com")).toThrow();
    expect(() => splitSellerName("bad label.fetchdog.eth")).toThrow();
  });

  it("DNS-encodes a name as length-prefixed labels ending in zero", () => {
    expect(dnsEncodeName("alice.fetchdog.eth")).toBe(
      "0x05616c696365086665746368646f6703657468" + "00",
    );
  });
});

describe("constants", () => {
  it("ROLES_ALL is the all-ones nibble bitmap used by ENSv2", () => {
    expect(ROLES_ALL).toBe(BigInt(`0x${"1".repeat(64)}`));
  });
  it("uses the live Sepolia ENSv2 deployment, not the repository's other deployment set", () => {
    expect(ENSV2_SEPOLIA.ethRegistry).toBe("0xd4ebcbbdf463c9c45784603db0ddd499bc44a8b4");
    expect(ENSV2_SEPOLIA.permissionedResolverImpl).toBe(
      "0x115eb53f0c60696633855f90b138178fb40b2b2c",
    );
  });
  it("derives a stable per-name salt for the parent's UserRegistry", () => {
    expect(userRegistrySalt("fetchdog.eth")).toBe(userRegistrySalt("fetchdog.eth"));
    expect(userRegistrySalt("fetchdog.eth")).not.toBe(userRegistrySalt("other.eth"));
  });
});

describe("sellerRecordCalls", () => {
  const calls = sellerRecordCalls({
    name: "alice.fetchdog.eth",
    endpoint: "https://seller.example/mcp",
    payTo: PAY_TO,
    usdcEvmAddress: USDC,
    registry: REGISTRY,
    agentId: "234",
  });
  const decoded = calls.map((data) => decodeFunctionData({ abi: permissionedResolverAbi, data }));

  it("writes five records with the resolver's setText / setAddress / setData", () => {
    expect(decoded.map((d) => d.functionName)).toEqual([
      "setText",
      "setAddress",
      "setData",
      "setText",
      "setText",
    ]);
    expect(toFunctionSelector("setText(bytes,string,string)")).toBe("0xc7279f88");
  });

  it("targets the DNS-encoded seller name in every call", () => {
    for (const d of decoded) expect(d.args?.[0]).toBe(dnsEncodeName("alice.fetchdog.eth"));
  });

  it("writes the endpoint, the Hedera payee address (coin type 0x80000128), the USDC preference, and the identity links", () => {
    expect(decoded[0]?.args).toEqual([
      dnsEncodeName("alice.fetchdog.eth"),
      "agent-endpoint[mcp]",
      "https://seller.example/mcp",
    ]);
    expect(decoded[1]?.args?.[1]).toBe(0x80000128n);
    expect(decoded[1]?.args?.[2]).toBe(PAY_TO.toLowerCase());
    expect(decoded[2]?.args?.[1]).toBe("payment-preference");
    expect(decoded[2]?.args?.[2]).toBe(`0x0001000002012814${USDC.slice(2)}`);
    expect(decoded[3]?.args?.[1]).toBe(
      "agent-registration[0x00010000020128148004a818bfb912233c491871b3d84c89a494bd9e][234]",
    );
    expect(decoded[3]?.args?.[2]).toBe("1");
    expect(decoded[4]?.args?.[1]).toBe("agent-context");
    expect(JSON.parse(String(decoded[4]?.args?.[2]))).toEqual({
      registry: `eip155:296:${REGISTRY}`,
      agentId: "234",
    });
  });

  it("leaves the endpoint out until a public URL exists", () => {
    const without = sellerRecordCalls({
      name: "alice.fetchdog.eth",
      payTo: PAY_TO,
      usdcEvmAddress: USDC,
      registry: REGISTRY,
      agentId: "234",
    });
    expect(without).toHaveLength(4);
  });

  it("refuses an agent id that cannot be an ENSIP-25 key part", () => {
    expect(() =>
      sellerRecordCalls({
        name: "alice.fetchdog.eth",
        payTo: PAY_TO,
        usdcEvmAddress: USDC,
        registry: REGISTRY,
        agentId: "1]",
      }),
    ).toThrow();
  });
});

describe("eacSetters (what an author may write, FR-024)", () => {
  it("builds one setText call per delegated key, aimed at the seller name, with an empty value", async () => {
    const { eacSetters, DELEGATED_KEYS } = await import("../../../scripts/lib/ensv2");
    const setters = eacSetters("alice.fetchdog.eth", DELEGATED_KEYS);
    const decoded = setters.map((data) =>
      decodeFunctionData({ abi: permissionedResolverAbi, data }),
    );
    expect(decoded.map((d) => d.functionName)).toEqual(["setText", "setText"]);
    expect(decoded.map((d) => d.args?.[1])).toEqual(["agent-endpoint[mcp]", "com.fetchdog.price"]);
    expect(decoded.every((d) => d.args?.[2] === "")).toBe(true);
  });

  it("delegates the endpoint and the price only, never the payee, the asset or the identity", async () => {
    const { DELEGATED_KEYS } = await import("../../../scripts/lib/ensv2");
    expect(DELEGATED_KEYS).toEqual(["agent-endpoint[mcp]", "com.fetchdog.price"]);
  });
});
