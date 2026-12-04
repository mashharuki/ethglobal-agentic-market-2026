import { describe, expect, it, vi } from "vitest";
import {
  coinTypeForEvmChain,
  createEnsReader,
  ENS_RECORD_KEYS,
  type EnsClient,
  EnsNameError,
  encodeEvmInteropAddress,
  hasAgentRegistration,
  normalizeEnsName,
  readSellerRecords,
  SEPOLIA_UNIVERSAL_RESOLVER_V2,
} from "../../../packages/shared/src/index";
import { encodeBytes } from "./fixtures";

const NAME = "alice.fetchdog.example.eth";
const PAY_TO = "0x326e3F24542507f2B8dc251dC7Da529C0C2B5972";
const RESOLVER = "0xe6bBB41476BcCCf30ee2aEB963D89cA281429Fd2";
const HEDERA_USDC = "0x0000000000000000000000000000000000068cda";
const REGISTRY = "0x8004A818BFB912233c491871b3d84c89A494BD9e";

interface Fake {
  texts?: Record<string, string>;
  addr?: string | null;
  data?: string;
}

const fakeClient = (fake: Fake) => {
  const getEnsText = vi.fn(async ({ key }: { key: string }) => fake.texts?.[key] ?? null);
  const getEnsAddress = vi.fn(async () => fake.addr ?? null);
  const readContract = vi.fn(async () => [encodeBytes(fake.data ?? "0x"), RESOLVER]);
  return {
    client: { getEnsText, getEnsAddress, readContract } as unknown as EnsClient,
    getEnsText,
    getEnsAddress,
    readContract,
  };
};

describe("normalizeEnsName", () => {
  it("normalizes case (ENSIP-15) and rejects names that cannot be normalized", () => {
    expect(normalizeEnsName("Alice.Fetchdog.ETH")).toBe("alice.fetchdog.eth");
    expect(() => normalizeEnsName("bad name.eth")).toThrow(EnsNameError);
  });
});

describe("readSellerRecords", () => {
  it("reads endpoint, payTo and payment-preference from ENS every time", async () => {
    const fake = fakeClient({
      texts: { [ENS_RECORD_KEYS.mcpEndpoint]: "https://seller.example/mcp" },
      addr: PAY_TO,
      data: encodeEvmInteropAddress(296, HEDERA_USDC),
    });
    const records = await readSellerRecords(createEnsReader(fake.client), NAME, 296);
    expect(records.mcpEndpoint).toBe("https://seller.example/mcp");
    expect(records.payTo).toBe(PAY_TO);
    expect(records.paymentPreference?.[0]).toMatchObject({ chainId: 296 });
  });

  it("asks for coin type 0x80000128 (BigInt) on the V2 universal resolver", async () => {
    const fake = fakeClient({ addr: PAY_TO });
    await readSellerRecords(createEnsReader(fake.client), NAME, 296);
    expect(fake.getEnsAddress).toHaveBeenCalledWith({
      name: NAME,
      coinType: coinTypeForEvmChain(296),
      universalResolverAddress: SEPOLIA_UNIVERSAL_RESOLVER_V2,
    });
    expect(coinTypeForEvmChain(296)).toBe(0x80000128n);
  });

  it("returns null for records that are missing so the caller can stop and say which", async () => {
    const records = await readSellerRecords(createEnsReader(fakeClient({}).client), NAME, 296);
    expect(records).toMatchObject({ mcpEndpoint: null, payTo: null, paymentPreference: null });
  });

  it("rejects a malformed payment-preference instead of trusting part of it", async () => {
    const fake = fakeClient({ addr: PAY_TO, data: "0x000100000201" });
    await expect(readSellerRecords(createEnsReader(fake.client), NAME, 296)).rejects.toThrow();
  });

  it("does not use a hardcoded seller value: nothing is returned without ENS", async () => {
    const fake = fakeClient({ texts: {}, addr: null });
    const records = await readSellerRecords(createEnsReader(fake.client), NAME, 296);
    expect(records.payTo).toBeNull();
    expect(fake.getEnsText).toHaveBeenCalled();
  });
});

describe("hasAgentRegistration (ENSIP-25, ENS side)", () => {
  const registry = encodeEvmInteropAddress(296, REGISTRY);
  const key = `agent-registration[${registry}][234]`;

  it("is true for a non-empty record and false for an empty or missing one", async () => {
    const present = fakeClient({ texts: { [key]: "1" } });
    expect(await hasAgentRegistration(createEnsReader(present.client), NAME, registry, 234n)).toBe(
      true,
    );
    const missing = fakeClient({ texts: {} });
    expect(await hasAgentRegistration(createEnsReader(missing.client), NAME, registry, 234n)).toBe(
      false,
    );
    const wrongAgent = fakeClient({ texts: { [key]: "1" } });
    expect(
      await hasAgentRegistration(createEnsReader(wrongAgent.client), NAME, registry, 235n),
    ).toBe(false);
  });
});
