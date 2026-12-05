import { describe, expect, it } from "vitest";
import { buildRegistrationFile, decodeDataUri, toDataUri } from "../../../scripts/lib/erc8004-file";

const REGISTRY = "0x8004A818BFB912233c491871b3d84c89A494BD9e";
const existing = {
  type: "https://eips.ethereum.org/EIPS/eip-8004#registration-v1",
  name: "agent-b",
  services: [
    { name: "MCP", endpoint: "https://example.invalid/agent-b/mcp" },
    { name: "ENS", endpoint: "agent-b.sealedmkt-spike01.eth" },
  ],
  registrations: [{ agentId: 234, agentRegistry: `eip155:296:${REGISTRY}` }],
  extra: { keep: true },
};

describe("buildRegistrationFile", () => {
  it("points the ENS and MCP services at the new name and endpoint and keeps everything else", () => {
    const next = buildRegistrationFile(existing, {
      ensName: "alice.fetchdog.eth",
      mcpEndpoint: "https://seller.example/mcp",
      agentId: 234,
      registry: REGISTRY,
      chainId: 296,
    });
    expect(next.services).toEqual([
      { name: "MCP", endpoint: "https://seller.example/mcp" },
      { name: "ENS", endpoint: "alice.fetchdog.eth" },
    ]);
    expect(next.registrations).toEqual([{ agentId: 234, agentRegistry: `eip155:296:${REGISTRY}` }]);
    expect(next.name).toBe("agent-b");
    expect(next.extra).toEqual({ keep: true });
  });

  it("keeps the current MCP endpoint when none is given yet, and adds missing parts", () => {
    const next = buildRegistrationFile(
      {},
      { ensName: "alice.fetchdog.eth", agentId: 234, registry: REGISTRY, chainId: 296 },
    );
    expect(next.services).toEqual([{ name: "ENS", endpoint: "alice.fetchdog.eth" }]);
    expect(next.registrations).toHaveLength(1);
    const kept = buildRegistrationFile(existing, {
      ensName: "alice.fetchdog.eth",
      agentId: 234,
      registry: REGISTRY,
      chainId: 296,
    });
    expect(kept.services?.find((s) => s.name === "MCP")?.endpoint).toBe(
      "https://example.invalid/agent-b/mcp",
    );
  });

  it("does not duplicate the self-registration when run twice", () => {
    const input = { ensName: "alice.fetchdog.eth", agentId: 234, registry: REGISTRY, chainId: 296 };
    const once = buildRegistrationFile(existing, input);
    expect(buildRegistrationFile(once, input)).toEqual(once);
  });
});

describe("data URIs", () => {
  it("round-trips a file with non-ASCII text through a base64 data URI", () => {
    const file = { name: "記事の著者", services: [] };
    const uri = toDataUri(file);
    expect(uri.startsWith("data:application/json;base64,")).toBe(true);
    expect(decodeDataUri(uri)).toEqual(file);
  });
  it("refuses anything that is not a JSON data URI", () => {
    expect(() => decodeDataUri("https://example.com/x.json")).toThrow();
  });
});
