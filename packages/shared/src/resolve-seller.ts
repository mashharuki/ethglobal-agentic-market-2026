import { z } from "zod";
import {
  EnsNameError,
  type EnsReader,
  normalizeEnsName,
  readSellerRecords,
  readTextRecord,
} from "./ens.ts";
import { HEDERA_TESTNET_ERC8004_REGISTRY, verifyAgentIdentity } from "./erc8004.ts";
import { accountIdForEvmAddress, type MirrorClient } from "./mirror.ts";
import type { SellerResolution } from "./schemas.ts";

// Used by the buyer MCP and by the live-demo page, so both read a seller the same way.
// Everything about a seller comes from its ENS name, every time: nothing is cached or hardcoded
// (FR-015). Missing records are named so the buyer can stop and say which one.
// The ERC-8004 agent id is read from the operator-written `agent-context` record (ENSIP-26); only
// the known Hedera Testnet registry is accepted there.

const AgentContextSchema = z.object({
  registry: z.string(),
  agentId: z.string().regex(/^\d+$/),
});

export type ResolveOutcome =
  | { kind: "resolved"; resolution: SellerResolution }
  | { kind: "incomplete"; missing: string[] }
  | { kind: "invalid_name" };

export interface ResolveDeps {
  ens: EnsReader;
  mirror: MirrorClient;
  paymentChainId: number;
}

function parseAgentContext(text: string | null): { agentId: bigint } | null {
  if (text === null) return null;
  try {
    const parsed = AgentContextSchema.safeParse(JSON.parse(text));
    if (!parsed.success) return null;
    const known = `eip155:${HEDERA_TESTNET_ERC8004_REGISTRY.chainId}:${HEDERA_TESTNET_ERC8004_REGISTRY.address}`;
    return parsed.data.registry.toLowerCase() === known.toLowerCase()
      ? { agentId: BigInt(parsed.data.agentId) }
      : null;
  } catch {
    return null;
  }
}

export async function resolveSeller(deps: ResolveDeps, name: string): Promise<ResolveOutcome> {
  let ensName: string;
  try {
    ensName = normalizeEnsName(name);
  } catch (error) {
    if (error instanceof EnsNameError) return { kind: "invalid_name" };
    throw error;
  }
  const [records, contextText] = await Promise.all([
    readSellerRecords(deps.ens, ensName, deps.paymentChainId),
    readTextRecord(deps.ens, ensName, "agent-context"),
  ]);
  const asset = records.paymentPreference?.find(
    (entry) => entry.chainId === deps.paymentChainId && entry.address !== null,
  );
  const context = parseAgentContext(contextText);

  const missing: string[] = [];
  if (records.mcpEndpoint === null) missing.push("agent-endpoint[mcp]");
  if (records.payTo === null) missing.push(`addr(chain ${deps.paymentChainId})`);
  if (asset === undefined) missing.push("payment-preference");
  if (context === null) missing.push("agent-context");
  if (
    missing.length > 0 ||
    records.mcpEndpoint === null ||
    records.payTo === null ||
    asset?.address == null ||
    context === null
  ) {
    return { kind: "incomplete", missing };
  }

  const hederaAccountId = await accountIdForEvmAddress(deps.mirror, records.payTo);
  if (hederaAccountId === null) return { kind: "incomplete", missing: ["payTo Hedera account"] };
  const identity = await verifyAgentIdentity(deps, {
    ensName,
    registry: HEDERA_TESTNET_ERC8004_REGISTRY,
    agentId: context.agentId,
    payTo: records.payTo,
  });
  return {
    kind: "resolved",
    resolution: {
      ensName,
      mcpEndpoint: records.mcpEndpoint,
      payTo: { evmAddress: records.payTo, hederaAccountId },
      paymentPreference: { chainId: deps.paymentChainId, asset: asset.address },
      identity,
    },
  };
}
