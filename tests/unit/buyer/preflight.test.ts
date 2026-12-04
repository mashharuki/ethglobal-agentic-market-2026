import { describe, expect, it } from "vitest";
import { type PreflightInput, preflight } from "../../../apps/buyer-mcp/src/wallet/preflight";
import { createMirrorClient, type SellerResolution } from "../../../packages/shared/src/index";
import { fakeFetch, jsonResponse } from "../shared/fixtures";

const USDC_EVM = "0x0000000000000000000000000000000000068cda";
const resolution: SellerResolution = {
  ensName: "alice.fetchdog.example.eth",
  mcpEndpoint: "https://seller.example/mcp",
  payTo: {
    evmAddress: "0x326e3F24542507f2B8dc251dC7Da529C0C2B5972",
    hederaAccountId: "0.0.11723619",
  },
  paymentPreference: { chainId: 296, asset: USDC_EVM },
  identity: {
    registry: "0x0001000002012814",
    agentId: "234",
    ensToRegistry: true,
    registryToEns: true,
    walletMatchesPayTo: true,
  },
};

let associated: Record<string, boolean> = {};
let mirrorCalls = 0;
const mirror = createMirrorClient(
  "https://mirror.example",
  fakeFetch({
    "/api/v1/accounts/0.0.5005/tokens": () => {
      mirrorCalls += 1;
      return jsonResponse({ tokens: associated["0.0.5005"] ? [{ token_id: "0.0.429274" }] : [] });
    },
    "/api/v1/accounts/0.0.11723619/tokens": () => {
      mirrorCalls += 1;
      return jsonResponse({
        tokens: associated["0.0.11723619"] ? [{ token_id: "0.0.429274" }] : [],
      });
    },
  }),
);

const input = (over: Partial<PreflightInput> = {}): PreflightInput => ({
  resolution,
  requirement: {
    asset: "0.0.429274",
    amount: "10000",
    payTo: "0.0.11723619",
    network: "hedera:testnet",
  },
  expectedPriceAtomic: "10000",
  buyerAccountId: "0.0.5005",
  maxAmountAtomic: "10000",
  remainingBudgetAtomic: "20000",
  ...over,
});

const reset = () => {
  associated = { "0.0.5005": true, "0.0.11723619": true };
  mirrorCalls = 0;
};

const failedChecks = async (over: Partial<PreflightInput>) => {
  const result = await preflight({ mirror }, input(over));
  return result.ok ? [] : result.failed.map((f) => f.check);
};

describe("preflight before signing (FR-016, SC-005)", () => {
  it("passes when name, identity, wallet, asset, price, budget and associations all agree", async () => {
    reset();
    expect(await preflight({ mirror }, input())).toEqual({ ok: true });
  });

  it("stops on a stale payee: the 402 payTo is not the account ENS names", async () => {
    reset();
    expect(
      await failedChecks({ requirement: { ...input().requirement, payTo: "0.0.10091279" } }),
    ).toEqual(["wallet"]);
    expect(mirrorCalls).toBe(0);
  });

  it("stops when the agent wallet is not the ENS payee", async () => {
    reset();
    const bad = { ...resolution, identity: { ...resolution.identity, walletMatchesPayTo: false } };
    expect(await failedChecks({ resolution: bad })).toEqual(["wallet"]);
  });

  it("stops when either direction of the ENS <-> registry link is false", async () => {
    reset();
    const a = { ...resolution, identity: { ...resolution.identity, ensToRegistry: false } };
    const b = { ...resolution, identity: { ...resolution.identity, registryToEns: false } };
    expect(await failedChecks({ resolution: a })).toEqual(["ens_to_registry"]);
    expect(await failedChecks({ resolution: b })).toEqual(["registry_to_ens"]);
  });

  it("stops when the 402 asset or network differs from the declared payment preference", async () => {
    reset();
    expect(await failedChecks({ requirement: { ...input().requirement, asset: "0.0.1" } })).toEqual(
      ["asset"],
    );
    expect(
      await failedChecks({ requirement: { ...input().requirement, network: "hedera:mainnet" } }),
    ).toEqual(["asset"]);
  });

  it("stops when the price differs from the one shown to the buyer, or exceeds the limits", async () => {
    reset();
    expect(await failedChecks({ expectedPriceAtomic: "9999" })).toEqual(["price"]);
    expect(await failedChecks({ maxAmountAtomic: "9999" })).toEqual(["budget"]);
    expect(await failedChecks({ remainingBudgetAtomic: "9999" })).toEqual(["budget"]);
  });

  it("stops before paying when the buyer or the payee has not associated the asset", async () => {
    reset();
    associated["0.0.5005"] = false;
    expect(await failedChecks({})).toEqual(["buyer_association"]);
    reset();
    associated["0.0.11723619"] = false;
    expect(await failedChecks({})).toEqual(["payee_association"]);
  });

  it("reports every failed check at once, with a reason for each", async () => {
    reset();
    const result = await preflight(
      { mirror },
      input({ requirement: { ...input().requirement, payTo: "0.0.1" }, maxAmountAtomic: "1" }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.failed.map((f) => f.check)).toEqual(["wallet", "budget"]);
      expect(result.failed.every((f) => f.detail.length > 0)).toBe(true);
    }
  });
});
