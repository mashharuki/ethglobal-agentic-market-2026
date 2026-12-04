import {
  type Address,
  decodeFunctionResult,
  encodeFunctionData,
  type Hex,
  isAddress,
  namehash,
  type PublicClient,
  parseAbi,
  toHex,
} from "viem";
import { normalize, packetToBytes } from "viem/ens";
import { agentRegistrationKey, decodePaymentPreference, type InteropAddress } from "./erc7930.ts";

/**
 * Sepolia's ENSv2 deployment is older than ENS main: `text(bytes32,...)` called on a resolver
 * directly reverts. Read through the UniversalResolverV2 (`resolve(name, data)`) instead.
 * This is a protocol contract, not a per-seller value; seller values come from ENS every time.
 */
export const SEPOLIA_UNIVERSAL_RESOLVER_V2: Address = "0x24e1d8e068620b647ca097f961a61055f4f42d72";

/** ENSIP-11: coin type of an EVM chain. Computed with BigInt (a JS number would go negative). */
export const coinTypeForEvmChain = (chainId: number | bigint): bigint =>
  0x80000000n | BigInt(chainId);

export const ENS_RECORD_KEYS = {
  mcpEndpoint: "agent-endpoint[mcp]",
  paymentPreference: "payment-preference",
} as const;

/** The subset of a viem public client that the reader needs (so tests can pass a fake). */
export type EnsClient = Pick<PublicClient, "getEnsText" | "getEnsAddress" | "readContract">;

export interface EnsReader {
  client: EnsClient;
  universalResolver: Address;
}

export function createEnsReader(
  client: EnsClient,
  universalResolver: Address = SEPOLIA_UNIVERSAL_RESOLVER_V2,
): EnsReader {
  return { client, universalResolver };
}

const universalResolverAbi = parseAbi([
  "function resolve(bytes name, bytes data) view returns (bytes, address)",
]);
const dataRecordAbi = parseAbi(["function data(bytes32 node, string key) view returns (bytes)"]);

export class EnsNameError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EnsNameError";
  }
}

/** ENSIP-15 normalization. Throws EnsNameError for names that cannot be normalized. */
export function normalizeEnsName(name: string): string {
  try {
    return normalize(name.trim());
  } catch {
    throw new EnsNameError(`invalid ENS name: ${name}`);
  }
}

/** Reads a text record. Returns null when the record is absent or empty. */
export async function readTextRecord(
  reader: EnsReader,
  name: string,
  key: string,
): Promise<string | null> {
  const value = await reader.client.getEnsText({
    name: normalizeEnsName(name),
    key,
    universalResolverAddress: reader.universalResolver,
  });
  return value === null || value === "" ? null : value;
}

/** Reads an `addr` record for a coin type (ENSIP-11). Returns null when absent. */
export async function readAddressRecord(
  reader: EnsReader,
  name: string,
  coinType: bigint,
): Promise<Address | null> {
  const value = await reader.client.getEnsAddress({
    name: normalizeEnsName(name),
    coinType,
    universalResolverAddress: reader.universalResolver,
  });
  return value && isAddress(value) ? value : null;
}

/** Reads an ENSIP-24 data record through the universal resolver. Returns null when empty. */
export async function readDataRecord(
  reader: EnsReader,
  name: string,
  key: string,
): Promise<Hex | null> {
  const normalized = normalizeEnsName(name);
  const call = encodeFunctionData({
    abi: dataRecordAbi,
    functionName: "data",
    args: [namehash(normalized), key],
  });
  const [result] = await reader.client.readContract({
    address: reader.universalResolver,
    abi: universalResolverAbi,
    functionName: "resolve",
    args: [toHex(packetToBytes(normalized)), call],
  });
  const value = decodeFunctionResult({ abi: dataRecordAbi, functionName: "data", data: result });
  return value === "0x" ? null : value;
}

export interface SellerEnsRecords {
  ensName: string;
  /** `agent-endpoint[mcp]` (ENSIP-26) */
  mcpEndpoint: string | null;
  /** `addr` for the payment chain (ENSIP-11) */
  payTo: Address | null;
  /** `payment-preference` (ENSIP-31), decoded; null when absent. Throws when malformed. */
  paymentPreference: InteropAddress[] | null;
}

/** Reads every record a buyer needs from a seller's ENS name. Nothing is cached or hardcoded. */
export async function readSellerRecords(
  reader: EnsReader,
  name: string,
  paymentChainId: number,
): Promise<SellerEnsRecords> {
  const ensName = normalizeEnsName(name);
  const [mcpEndpoint, payTo, preference] = await Promise.all([
    readTextRecord(reader, ensName, ENS_RECORD_KEYS.mcpEndpoint),
    readAddressRecord(reader, ensName, coinTypeForEvmChain(paymentChainId)),
    readDataRecord(reader, ensName, ENS_RECORD_KEYS.paymentPreference),
  ]);
  return {
    ensName,
    mcpEndpoint,
    payTo,
    paymentPreference: preference === null ? null : decodePaymentPreference(preference),
  };
}

/** ENSIP-25, ENS side: is `agent-registration[<registry>][<agentId>]` a non-empty record? */
export async function hasAgentRegistration(
  reader: EnsReader,
  name: string,
  registry: Hex,
  agentId: string | bigint,
): Promise<boolean> {
  const value = await readTextRecord(reader, name, agentRegistrationKey(registry, agentId));
  return value !== null;
}
