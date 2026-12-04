import { describe, expect, it } from "vitest";
import {
  createEnsReader,
  createMirrorClient,
  type EnsClient,
  encodeEvmInteropAddress,
  HEDERA_TESTNET_ERC8004_REGISTRY,
  parseRegistrationFile,
  verifyAgentIdentity,
} from "../../../packages/shared/src/index";
import { encodeAddress, encodeString, fakeFetch, jsonResponse, SELECTORS } from "./fixtures";

const NAME = "alice.fetchdog.example.eth";
const WALLET = "0x326e3F24542507f2B8dc251dC7Da529C0C2B5972";
const OTHER = "0x1111111111111111111111111111111111111111";
const REGISTRY = HEDERA_TESTNET_ERC8004_REGISTRY;
const REGISTRY_KEY = encodeEvmInteropAddress(REGISTRY.chainId, REGISTRY.address);

const registrationFile = (overrides: Record<string, unknown> = {}) => ({
  services: [
    { name: "MCP", endpoint: "https://seller.example/mcp" },
    { name: "ENS", endpoint: NAME },
  ],
  registrations: [{ agentId: 234, agentRegistry: `eip155:296:${REGISTRY.address}` }],
  ...overrides,
});

const dataUri = (file: unknown) =>
  `data:application/json;base64,${btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(file))))}`;

/** Fake Mirror Node: the registry answers ownerOf / getAgentWallet / tokenURI by selector. */
const mirrorWith = (opts: { wallet: string; file: unknown; accounts?: Record<string, string> }) =>
  createMirrorClient(
    "https://mirror.example",
    fakeFetch({
      "/api/v1/contracts/call": (_url, init) => {
        const { data } = JSON.parse(String(init?.body)) as { data: string };
        const selector = data.slice(0, 10);
        if (selector === SELECTORS.ownerOf) return jsonResponse({ result: encodeAddress(WALLET) });
        if (selector === SELECTORS.getAgentWallet)
          return jsonResponse({ result: encodeAddress(opts.wallet) });
        if (selector === SELECTORS.tokenURI)
          return jsonResponse({ result: encodeString(dataUri(opts.file)) });
        return jsonResponse({}, 400);
      },
      ...Object.fromEntries(
        Object.entries(opts.accounts ?? {}).map(([address, account]) => [
          `/api/v1/accounts/${address.toLowerCase()}`,
          () => jsonResponse({ account }),
        ]),
      ),
    }),
  );

const ensWith = (texts: Record<string, string>) =>
  createEnsReader({
    getEnsText: async ({ key }: { key: string }) => texts[key] ?? null,
  } as unknown as EnsClient);

const registrationKey = `agent-registration[${REGISTRY_KEY}][234]`;
const ok = { [registrationKey]: "1" };

describe("verifyAgentIdentity", () => {
  it("passes when ENS, the registry and the wallet all agree", async () => {
    const result = await verifyAgentIdentity(
      { ens: ensWith(ok), mirror: mirrorWith({ wallet: WALLET, file: registrationFile() }) },
      { ensName: NAME, registry: REGISTRY, agentId: 234n, payTo: WALLET },
    );
    expect(result).toEqual({
      registry: REGISTRY_KEY,
      agentId: "234",
      ensToRegistry: true,
      registryToEns: true,
      walletMatchesPayTo: true,
    });
  });

  it("fails ENS -> registry when the ENSIP-25 record is missing", async () => {
    const result = await verifyAgentIdentity(
      { ens: ensWith({}), mirror: mirrorWith({ wallet: WALLET, file: registrationFile() }) },
      { ensName: NAME, registry: REGISTRY, agentId: 234n, payTo: WALLET },
    );
    expect(result.ensToRegistry).toBe(false);
  });

  it("fails registry -> ENS when the file names another ENS name or does not refer back", async () => {
    const other = registrationFile({
      services: [{ name: "ENS", endpoint: "someone-else.example.eth" }],
    });
    const wrongName = await verifyAgentIdentity(
      { ens: ensWith(ok), mirror: mirrorWith({ wallet: WALLET, file: other }) },
      { ensName: NAME, registry: REGISTRY, agentId: 234n, payTo: WALLET },
    );
    expect(wrongName.registryToEns).toBe(false);

    const noSelfReference = registrationFile({ registrations: [] });
    const noBack = await verifyAgentIdentity(
      { ens: ensWith(ok), mirror: mirrorWith({ wallet: WALLET, file: noSelfReference }) },
      { ensName: NAME, registry: REGISTRY, agentId: 234n, payTo: WALLET },
    );
    expect(noBack.registryToEns).toBe(false);
  });

  it("fails the wallet check for a stale payTo (a different Hedera account)", async () => {
    const result = await verifyAgentIdentity(
      {
        ens: ensWith(ok),
        mirror: mirrorWith({
          wallet: WALLET,
          file: registrationFile(),
          accounts: { [WALLET]: "0.0.11723619", [OTHER]: "0.0.10091279" },
        }),
      },
      { ensName: NAME, registry: REGISTRY, agentId: 234n, payTo: OTHER },
    );
    expect(result.walletMatchesPayTo).toBe(false);
  });

  it("treats two EVM forms of the same Hedera account as the same wallet", async () => {
    const longZero = "0x0000000000000000000000000000000000b2c3e3";
    const result = await verifyAgentIdentity(
      {
        ens: ensWith(ok),
        mirror: mirrorWith({
          wallet: WALLET,
          file: registrationFile(),
          accounts: { [WALLET]: "0.0.11723619", [longZero]: "0.0.11723619" },
        }),
      },
      { ensName: NAME, registry: REGISTRY, agentId: 234n, payTo: longZero },
    );
    expect(result.walletMatchesPayTo).toBe(true);
  });

  it("fails the wallet check when ENS has no payTo", async () => {
    const result = await verifyAgentIdentity(
      { ens: ensWith(ok), mirror: mirrorWith({ wallet: WALLET, file: registrationFile() }) },
      { ensName: NAME, registry: REGISTRY, agentId: 234n, payTo: null },
    );
    expect(result.walletMatchesPayTo).toBe(false);
  });
});

describe("parseRegistrationFile", () => {
  it("parses base64 and URL-encoded data URIs and ignores anything else", () => {
    const file = registrationFile();
    expect(parseRegistrationFile(dataUri(file))?.services).toHaveLength(2);
    expect(
      parseRegistrationFile(`data:application/json,${encodeURIComponent(JSON.stringify(file))}`)
        ?.services,
    ).toHaveLength(2);
    expect(parseRegistrationFile("https://example.invalid/file.json")).toBeNull();
    expect(parseRegistrationFile("data:application/json;base64,!!!")).toBeNull();
    expect(
      parseRegistrationFile(`data:application/json,${encodeURIComponent("{not json")}`),
    ).toBeNull();
  });
});
