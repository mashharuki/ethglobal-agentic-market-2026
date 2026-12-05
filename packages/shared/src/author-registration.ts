import { keccak256, toHex } from "viem";
import { z } from "zod";
import { HEDERA_TESTNET_ERC8004_REGISTRY as registry } from "./erc8004.ts";

export const authorLabel = z
  .string()
  .trim()
  .toLowerCase()
  .min(1)
  .max(40)
  .regex(/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/)
  .refine((label) => !label.includes("--"));
export const sellerEndpoint = "https://fetchdog-seller-mcp.avp-104-106-107-a78.workers.dev/mcp";
export function authorAgentUri(authorId: string, name: string, agentId?: string): string {
  const record = {
    type: "https://eips.ethereum.org/EIPS/eip-8004#registration-v1",
    name,
    fetchdogAuthor: keccak256(toHex(JSON.stringify(["fetchdog.eth", authorId, name]))),
    services: [
      { name: "ENS", endpoint: name },
      { name: "MCP", endpoint: sellerEndpoint },
    ],
    registrations: agentId
      ? [{ agentId, agentRegistry: `eip155:${registry.chainId}:${registry.address}` }]
      : [],
  };
  return "data:application/json;base64," + btoa(JSON.stringify(record));
}

export function registrationConsent(author: string, name: string, agentId: string) {
  return [
    "FetchDog author registration (Sepolia / Hedera Testnet)",
    name,
    "Agent " + agentId,
    "Login " + keccak256(toHex(author)),
  ].join("\n");
}

export const authorFeeTarget = 5n * 10n ** 18n;
export function authorFeeConsent(author: string, name: string, wallet: string) {
  return [
    "FetchDog initial registration fees (Hedera Testnet, chain 296)",
    name,
    wallet.toLowerCase(),
    "Login " + keccak256(toHex(author)),
  ].join("\n");
}
