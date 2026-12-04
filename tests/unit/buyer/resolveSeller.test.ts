import { describe, expect, it } from "vitest";
import { resolveSeller } from "../../../apps/buyer-mcp/src/discovery/resolveSeller";
import {
  createEnsReader,
  createMirrorClient,
  type EnsClient,
  encodeEvmInteropAddress,
  HEDERA_TESTNET_ERC8004_REGISTRY as REGISTRY,
} from "../../../packages/shared/src/index";
import {
  encodeAddress,
  encodeBytes,
  encodeString,
  fakeFetch,
  jsonResponse,
  SELECTORS,
} from "../shared/fixtures";

const NAME = "alice.fetchdog.example.eth";
const WALLET = "0x326e3F24542507f2B8dc251dC7Da529C0C2B5972";
const USDC = "0x0000000000000000000000000000000000068cda";
const REGISTRY_KEY = encodeEvmInteropAddress(REGISTRY.chainId, REGISTRY.address);
const AGENT_ID = "234";

const dataUri = (file: unknown) =>
  `data:application/json;base64,${btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(file))))}`;

const goodTexts: Record<string, string> = {
  "agent-endpoint[mcp]": "https://seller.example/mcp",
  "agent-context": JSON.stringify({
    registry: `eip155:296:${REGISTRY.address}`,
    agentId: AGENT_ID,
  }),
  [`agent-registration[${REGISTRY_KEY}][${AGENT_ID}]`]: "1",
};

const build = (
  over: { texts?: Record<string, string>; addr?: string | null; pref?: string | null } = {},
) => {
  const texts = over.texts ?? goodTexts;
  const pref = over.pref === undefined ? encodeEvmInteropAddress(296, USDC) : over.pref;
  const ens = createEnsReader({
    getEnsText: async ({ key }: { key: string }) => texts[key] ?? null,
    getEnsAddress: async () => (over.addr === undefined ? WALLET : over.addr),
    readContract: async () => [encodeBytes(pref ?? "0x"), WALLET],
  } as unknown as EnsClient);
  const file = {
    services: [{ name: "ENS", endpoint: NAME }],
    registrations: [{ agentId: Number(AGENT_ID), agentRegistry: `eip155:296:${REGISTRY.address}` }],
  };
  const mirror = createMirrorClient(
    "https://mirror.example",
    fakeFetch({
      "/api/v1/contracts/call": (_u, init) => {
        const { data } = JSON.parse(String(init?.body)) as { data: string };
        const sel = data.slice(0, 10);
        if (sel === SELECTORS.ownerOf || sel === SELECTORS.getAgentWallet)
          return jsonResponse({ result: encodeAddress(WALLET) });
        if (sel === SELECTORS.tokenURI)
          return jsonResponse({ result: encodeString(dataUri(file)) });
        return jsonResponse({}, 400);
      },
      [`/api/v1/accounts/${WALLET.toLowerCase()}`]: () => jsonResponse({ account: "0.0.11723619" }),
    }),
  );
  return { ens, mirror, paymentChainId: 296 };
};

describe("resolveSeller", () => {
  it("resolves endpoint, payee, asset and a two-way identity from the ENS name", async () => {
    const result = await resolveSeller(build(), NAME);
    expect(result).toEqual({
      kind: "resolved",
      resolution: {
        ensName: NAME,
        mcpEndpoint: "https://seller.example/mcp",
        payTo: { evmAddress: WALLET, hederaAccountId: "0.0.11723619" },
        paymentPreference: { chainId: 296, asset: "0x0000000000000000000000000000000000068cDa" },
        identity: {
          registry: REGISTRY_KEY,
          agentId: AGENT_ID,
          ensToRegistry: true,
          registryToEns: true,
          walletMatchesPayTo: true,
        },
      },
    });
  });

  it("names every record that is missing instead of guessing", async () => {
    const result = await resolveSeller(build({ texts: {}, addr: null, pref: null }), NAME);
    expect(result).toMatchObject({ kind: "incomplete" });
    expect(result.kind === "incomplete" && result.missing).toEqual([
      "agent-endpoint[mcp]",
      "addr(chain 296)",
      "payment-preference",
      "agent-context",
    ]);
  });

  it("does not accept a registry other than the known ERC-8004 registry in agent-context", async () => {
    const texts = {
      ...goodTexts,
      "agent-context": JSON.stringify({
        registry: "eip155:296:0x1111111111111111111111111111111111111111",
        agentId: AGENT_ID,
      }),
    };
    const result = await resolveSeller(build({ texts }), NAME);
    expect(result).toMatchObject({ kind: "incomplete", missing: ["agent-context"] });
  });

  it("reports a failed ENS -> registry link as identity.ensToRegistry=false", async () => {
    const { [`agent-registration[${REGISTRY_KEY}][${AGENT_ID}]`]: _drop, ...texts } = goodTexts;
    const result = await resolveSeller(build({ texts }), NAME);
    expect(result.kind === "resolved" && result.resolution.identity.ensToRegistry).toBe(false);
  });

  it("rejects a name that cannot be normalized", async () => {
    expect(await resolveSeller(build(), "bad name.eth")).toEqual({ kind: "invalid_name" });
  });

  it("ignores payment-preference entries for other chains", async () => {
    const result = await resolveSeller(
      build({ pref: encodeEvmInteropAddress(11155111, USDC) }),
      NAME,
    );
    expect(result.kind === "incomplete" && result.missing).toEqual(["payment-preference"]);
  });
});
