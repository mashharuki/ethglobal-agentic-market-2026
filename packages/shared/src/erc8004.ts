import {
  type Address,
  decodeFunctionResult,
  encodeFunctionData,
  getAddress,
  type Hex,
  parseAbi,
} from "viem";
import { z } from "zod";
import { type EnsReader, hasAgentRegistration, normalizeEnsName } from "./ens.ts";
import { encodeEvmInteropAddress } from "./erc7930.ts";
import { accountIdForEvmAddress, contractCall, type MirrorClient } from "./mirror.ts";

// ERC-8004 Identity Registry on Hedera, read through the Mirror Node, and the two-way check
// that ties it to an ENS name (ENSIP-25).

export interface Erc8004Registry {
  chainId: number;
  address: Address;
}

/** The Identity Registry shares one address on Sepolia and Hedera Testnet (chain 296). */
export const HEDERA_TESTNET_ERC8004_REGISTRY: Erc8004Registry = {
  chainId: 296,
  address: "0x8004A818BFB912233c491871b3d84c89A494BD9e",
};

const registryAbi = parseAbi([
  "function ownerOf(uint256 tokenId) view returns (address)",
  "function getAgentWallet(uint256 agentId) view returns (address)",
  "function tokenURI(uint256 tokenId) view returns (string)",
]);

export interface AgentRecord {
  owner: Address;
  agentWallet: Address;
  tokenUri: string;
}

export async function readAgent(
  mirror: MirrorClient,
  registry: Erc8004Registry,
  agentId: bigint,
): Promise<AgentRecord> {
  const call = (data: Hex) => contractCall(mirror, registry.address, data);
  const [ownerRaw, walletRaw, uriRaw] = await Promise.all([
    call(encodeFunctionData({ abi: registryAbi, functionName: "ownerOf", args: [agentId] })),
    call(encodeFunctionData({ abi: registryAbi, functionName: "getAgentWallet", args: [agentId] })),
    call(encodeFunctionData({ abi: registryAbi, functionName: "tokenURI", args: [agentId] })),
  ]);
  return {
    owner: decodeFunctionResult({ abi: registryAbi, functionName: "ownerOf", data: ownerRaw }),
    agentWallet: decodeFunctionResult({
      abi: registryAbi,
      functionName: "getAgentWallet",
      data: walletRaw,
    }),
    tokenUri: decodeFunctionResult({ abi: registryAbi, functionName: "tokenURI", data: uriRaw }),
  };
}

const registrationFileSchema = z.object({
  services: z.array(z.object({ name: z.string(), endpoint: z.string() })).default([]),
  registrations: z
    .array(z.object({ agentId: z.union([z.number(), z.string()]), agentRegistry: z.string() }))
    .default([]),
});

export type RegistrationFile = z.infer<typeof registrationFileSchema>;

/** Parses the registration file behind `tokenURI`. Only `data:` URIs are supported. */
export function parseRegistrationFile(tokenUri: string): RegistrationFile | null {
  const match = /^data:application\/json(;base64)?,(.*)$/s.exec(tokenUri);
  if (!match) return null;
  try {
    const text = match[1]
      ? new TextDecoder().decode(Uint8Array.from(atob(match[2] ?? ""), (c) => c.charCodeAt(0)))
      : decodeURIComponent(match[2] ?? "");
    const parsed = registrationFileSchema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export interface IdentityCheck {
  /** ERC-7930 form of the registry (the `<registry>` part of the ENSIP-25 key) */
  registry: Hex;
  agentId: string;
  /** ENS record `agent-registration[<registry>][<agentId>]` is non-empty */
  ensToRegistry: boolean;
  /** The registration file names this ENS name and refers back to this registry and agent id */
  registryToEns: boolean;
  /** The agent's wallet is the same Hedera account as the ENS payment address */
  walletMatchesPayTo: boolean;
}

export interface IdentityDeps {
  ens: EnsReader;
  mirror: MirrorClient;
}

async function sameHederaAccount(mirror: MirrorClient, a: Address, b: Address): Promise<boolean> {
  if (getAddress(a) === getAddress(b)) return true;
  const [accountA, accountB] = await Promise.all([
    accountIdForEvmAddress(mirror, a),
    accountIdForEvmAddress(mirror, b),
  ]);
  return accountA !== null && accountA === accountB;
}

/** Checks the ENS name and the ERC-8004 identity point at each other, and at the same wallet. */
export async function verifyAgentIdentity(
  deps: IdentityDeps,
  input: { ensName: string; registry: Erc8004Registry; agentId: bigint; payTo: Address | null },
): Promise<IdentityCheck> {
  const ensName = normalizeEnsName(input.ensName);
  const registryKey = encodeEvmInteropAddress(input.registry.chainId, input.registry.address);
  const [ensToRegistry, agent] = await Promise.all([
    hasAgentRegistration(deps.ens, ensName, registryKey, input.agentId),
    readAgent(deps.mirror, input.registry, input.agentId),
  ]);

  const file = parseRegistrationFile(agent.tokenUri);
  const registryRef = `eip155:${input.registry.chainId}:${input.registry.address}`.toLowerCase();
  const namesEns =
    file?.services.some((s) => {
      if (s.name !== "ENS") return false;
      try {
        return normalizeEnsName(s.endpoint) === ensName;
      } catch {
        return false;
      }
    }) ?? false;
  const refersBack =
    file?.registrations.some(
      (r) =>
        String(r.agentId) === String(input.agentId) &&
        r.agentRegistry.toLowerCase() === registryRef,
    ) ?? false;

  const walletMatchesPayTo =
    input.payTo === null
      ? false
      : await sameHederaAccount(deps.mirror, agent.agentWallet, input.payTo);

  return {
    registry: registryKey,
    agentId: String(input.agentId),
    ensToRegistry,
    registryToEns: namesEns && refersBack,
    walletMatchesPayTo,
  };
}
