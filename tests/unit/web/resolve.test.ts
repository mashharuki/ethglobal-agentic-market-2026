import { describe, expect, it } from "vitest";
import { describeResolution } from "../../../apps/web/src/resolve/model";
import type { SellerResolution } from "../../../packages/shared/src/index";

const resolution: SellerResolution = {
  ensName: "alice.fetchdog.eth",
  mcpEndpoint: "https://seller.example/mcp",
  payTo: {
    evmAddress: "0x326e3F24542507f2B8dc251dC7Da529C0C2B5972",
    hederaAccountId: "0.0.11723619",
  },
  paymentPreference: { chainId: 296, asset: "0x0000000000000000000000000000000000068cDa" },
  identity: {
    registry: "0x00010000020128148004a818bfb912233c491871b3d84c89a494bd9e",
    agentId: "234",
    ensToRegistry: true,
    registryToEns: true,
    walletMatchesPayTo: true,
  },
};

describe("describeResolution (US5 AS1)", () => {
  it("shows endpoint, payee, asset and the three identity checks, all ok, for a complete name", () => {
    const view = describeResolution({ kind: "resolved", resolution });
    expect(view.allOk).toBe(true);
    expect(view.rows.map((r) => r.id)).toEqual([
      "endpoint",
      "payTo",
      "asset",
      "ensToRegistry",
      "registryToEns",
      "walletMatchesPayTo",
    ]);
    expect(view.rows.every((r) => r.status === "ok")).toBe(true);
    expect(view.rows.find((r) => r.id === "payTo")?.value).toContain("0.0.11723619");
    expect(view.rows.find((r) => r.id === "asset")?.href).toBe(
      "https://hashscan.io/testnet/token/0.0.429274",
    );
  });

  it("marks a failed identity check instead of hiding it", () => {
    const view = describeResolution({
      kind: "resolved",
      resolution: { ...resolution, identity: { ...resolution.identity, registryToEns: false } },
    });
    expect(view.allOk).toBe(false);
    expect(view.rows.find((r) => r.id === "registryToEns")?.status).toBe("fail");
    expect(view.rows.find((r) => r.id === "ensToRegistry")?.status).toBe("ok");
  });

  it("names each missing record when the values do not come together", () => {
    const view = describeResolution({
      kind: "incomplete",
      missing: ["agent-endpoint[mcp]", "payment-preference"],
    });
    expect(view.allOk).toBe(false);
    expect(view.rows.map((r) => [r.id, r.status])).toEqual([
      ["agent-endpoint[mcp]", "missing"],
      ["payment-preference", "missing"],
    ]);
    expect(view.summary).toContain("agent-endpoint[mcp]");
    expect(view.summary).toContain("payment-preference");
  });

  it("explains a name that cannot be read", () => {
    const view = describeResolution({ kind: "invalid_name" });
    expect(view.allOk).toBe(false);
    expect(view.rows).toEqual([]);
    expect(view.summary).toContain("名前");
  });
});
