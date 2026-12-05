import {
  type Address,
  encodeAbiParameters,
  encodeFunctionData,
  getAddress,
  type Hex,
  keccak256,
  namehash,
  parseAbi,
  stringToHex,
  toHex,
} from "viem";
import { packetToBytes } from "viem/ens";
import {
  agentRegistrationKey,
  coinTypeForEvmChain,
  encodeEvmInteropAddress,
} from "../../packages/shared/src/index.ts";

// Everything `register-seller` needs that does not touch the network: the live Sepolia ENSv2
// contract addresses and ABIs, and the encoding of a seller's records.
//
// The ABIs are the ones DEPLOYED on Sepolia (verified source on Blockscout, selectors checked in
// the deployed bytecode on 2026-12-05), which are older than the ens-contracts-v2 main branch:
// the resolver takes a DNS-encoded name (`setText(bytes,string,string)`), not a node.

export const ENSV2_SEPOLIA = {
  ethRegistry: "0xd4ebcbbdf463c9c45784603db0ddd499bc44a8b4",
  verifiableFactory: "0xda70306c98e97ece36f997a21368e53298572991",
  userRegistryImpl: "0x9bd8a88719068d09ecee662f36c0e3856708366a",
  permissionedResolverImpl: "0x115eb53f0c60696633855f90b138178fb40b2b2c",
} as const satisfies Record<string, Address>;

/** The all-roles bitmap (every role nibble set), used for the owner of a registry or name. */
export const ROLES_ALL = BigInt(`0x${"1".repeat(64)}`);

const PAYMENT_CHAIN_ID = 296; // Hedera Testnet as an EVM chain id

export const ethRegistryAbi = parseAbi([
  "function getSubregistry(string label) view returns (address)",
  "function getResolver(string label) view returns (address)",
  "function getTokenId(uint256 anyId) view returns (uint256)",
  "function getExpiry(uint256 anyId) view returns (uint64)",
  "function ownerOf(uint256 tokenId) view returns (address)",
  "function setSubregistry(uint256 anyId, address registry)",
  "function setResolver(uint256 anyId, address resolver)",
]);

export const userRegistryAbi = parseAbi([
  "function initialize((address account, uint256 roleBitmap)[] grants)",
  "function setParent(address parent, string label)",
  "function register(string label, address owner, address registry, address resolver, uint256 roleBitmap, uint64 expiry) returns (uint256)",
  "function getSubregistry(string label) view returns (address)",
  "function getResolver(string label) view returns (address)",
  "function getParent() view returns (address, string)",
  "function getStatus(uint256 anyId) view returns (uint8)",
  "function hasRootRoles(uint256 roleBitmap, address account) view returns (bool)",
  "function findExpiry(string label) view returns (uint64)",
  "function findOwner(string label) view returns (address)",
]);

export const permissionedResolverAbi = parseAbi([
  "function initialize((address account, uint256 roleBitmap)[] grants, bytes[] setters)",
  "function setText(bytes name, string key, string value)",
  "function setAddress(bytes name, uint256 coinType, bytes value)",
  "function setData(bytes name, string key, bytes value)",
  "function grantSetterRoles(bytes setter, address account) returns (bool)",
  "function multicall(bytes[] calls) returns (bytes[])",
]);

export const verifiableFactoryAbi = parseAbi([
  "function deployProxy(address implementation, uint256 salt, bytes data) returns (address)",
  "event ProxyDeployed(address indexed sender, address indexed proxyAddress, uint256 salt, address implementation)",
]);

/** `alice.fetchdog.eth` -> its parts. Only `<label>.<parent>.eth` is a seller name (FR-026). */
export function splitSellerName(input: string): { label: string; parent: string; name: string } {
  const name = input.trim().toLowerCase();
  const parts = name.split(".");
  const labelOk = (s: string | undefined): s is string => s !== undefined && /^[a-z0-9-]+$/.test(s);
  const [label, parent, tld] = parts;
  if (parts.length !== 3 || tld !== "eth" || !labelOk(label) || !labelOk(parent)) {
    throw new Error(`not a seller name of the form <label>.<parent>.eth: ${input}`);
  }
  return { label, parent, name };
}

/** DNS wire format of a name: length-prefixed labels ending in a zero byte. */
export const dnsEncodeName = (name: string): Hex => toHex(packetToBytes(name));

/** Salt for the UserRegistry that holds the subnames of `name` (same scheme as ens-contracts-v2). */
export function userRegistrySalt(name: string, version = 0n): bigint {
  return BigInt(
    keccak256(
      encodeAbiParameters(
        [{ type: "bytes32" }, { type: "bytes32" }, { type: "uint256" }],
        [keccak256(stringToHex("UserRegistry")), namehash(name), version],
      ),
    ),
  );
}

export interface SellerRecordInput {
  name: string;
  /** `/mcp` URL of the deployed seller MCP. Left out until a public URL exists (T042). */
  endpoint?: string;
  /** The payee's EVM address on Hedera (what ENS stores for coin type 0x80000128). */
  payTo: Address;
  /** The payment asset's EVM address (the USDC token's long-zero address). */
  usdcEvmAddress: Address;
  /** The ERC-8004 Identity Registry. */
  registry: Address;
  agentId: string;
}

/**
 * The resolver calls that write a seller's records (contracts/ens-records.md): endpoint, payee,
 * payment preference, the ENSIP-25 link to the registry, and the agent context that carries the
 * agent id (ENSIP-26). Every call targets the DNS-encoded seller name.
 */
export function sellerRecordCalls(input: SellerRecordInput): Hex[] {
  const target = dnsEncodeName(input.name);
  const registryKey = encodeEvmInteropAddress(PAYMENT_CHAIN_ID, input.registry);
  const call = (data: Parameters<typeof encodeFunctionData<typeof permissionedResolverAbi>>[0]) =>
    encodeFunctionData(data);
  return [
    ...(input.endpoint === undefined
      ? []
      : [
          call({
            abi: permissionedResolverAbi,
            functionName: "setText",
            args: [target, "agent-endpoint[mcp]", input.endpoint],
          }),
        ]),
    call({
      abi: permissionedResolverAbi,
      functionName: "setAddress",
      args: [target, coinTypeForEvmChain(PAYMENT_CHAIN_ID), input.payTo.toLowerCase() as Hex],
    }),
    call({
      abi: permissionedResolverAbi,
      functionName: "setData",
      args: [
        target,
        "payment-preference",
        encodeEvmInteropAddress(PAYMENT_CHAIN_ID, input.usdcEvmAddress),
      ],
    }),
    call({
      abi: permissionedResolverAbi,
      functionName: "setText",
      args: [target, agentRegistrationKey(registryKey, input.agentId), "1"],
    }),
    call({
      abi: permissionedResolverAbi,
      functionName: "setText",
      args: [
        target,
        "agent-context",
        JSON.stringify({
          registry: `eip155:${PAYMENT_CHAIN_ID}:${getAddress(input.registry)}`,
          agentId: input.agentId,
        }),
      ],
    }),
  ];
}

/**
 * The records an author may change on their own (FR-024): the sales endpoint and the default price.
 * The payee (`addr`), the payment asset, the identity links and the agent context stay with the
 * operator. The price key is `com.fetchdog.price` (a reverse-DNS text key, written as atomic units).
 */
export const DELEGATED_KEYS = ["agent-endpoint[mcp]", "com.fetchdog.price"] as const;

/**
 * The `setText` calls (with an empty value) that name the records to delegate. The resolver reads a
 * key and a role from each; `grantSetterRoles(setter, author)` then lets the author write that key.
 */
export function eacSetters(name: string, keys: readonly string[]): Hex[] {
  const target = dnsEncodeName(name);
  return keys.map((key) =>
    encodeFunctionData({
      abi: permissionedResolverAbi,
      functionName: "setText",
      args: [target, key, ""],
    }),
  );
}
