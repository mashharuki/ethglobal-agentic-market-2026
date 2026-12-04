import { type Address, bytesToHex, getAddress, type Hex, hexToBytes, isHex } from "viem";

// ERC-7930 interoperable addresses (version 1), as used by ENSIP-25 and ENSIP-31:
//   version (2 bytes) | chain type (2 bytes) | chain reference length (1) | chain reference
//   | address length (1) | address
// Chain type 0x0000 is an EVM chain (the chain reference is the big-endian chain id).

export interface InteropAddress {
  version: number;
  chainType: number;
  chainReference: Hex;
  /** Set only for EVM chains (chain type 0x0000). */
  chainId: number | null;
  /** null for a chain identifier (zero-length address), e.g. a native asset. */
  address: Address | null;
}

export class InteropAddressError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InteropAddressError";
  }
}

const EVM_CHAIN_TYPE = 0x0000;
const VERSION_1 = 0x0001;

const toHexNoPad = (value: number): string => {
  const hex = value.toString(16);
  return hex.length % 2 === 0 ? hex : `0${hex}`;
};

/** Encodes an EVM token/contract address as a lowercase ERC-7930 hex string (version 1). */
export function encodeEvmInteropAddress(chainId: number, address: Address): Hex {
  if (!Number.isSafeInteger(chainId) || chainId <= 0) {
    throw new InteropAddressError(`invalid chain id: ${chainId}`);
  }
  const reference = toHexNoPad(chainId);
  const referenceLength = reference.length / 2;
  if (referenceLength > 255) throw new InteropAddressError("chain reference too long");
  const bytes = `0001${"0000"}${toHexNoPad(referenceLength)}${reference}14${getAddress(address).slice(2)}`;
  return `0x${bytes.toLowerCase()}`;
}

/** Decodes one entry starting at `offset`. Returns the entry and the offset after it. */
export function decodeInteropAddressAt(
  bytes: Uint8Array,
  offset: number,
): { entry: InteropAddress; next: number } {
  const need = (end: number): void => {
    if (end > bytes.length) throw new InteropAddressError("truncated interoperable address");
  };
  need(offset + 5);
  const version = (bytes[offset] ?? 0) * 256 + (bytes[offset + 1] ?? 0);
  if (version !== VERSION_1) throw new InteropAddressError(`unsupported version: ${version}`);
  const chainType = (bytes[offset + 2] ?? 0) * 256 + (bytes[offset + 3] ?? 0);
  const referenceLength = bytes[offset + 4] ?? 0;
  const referenceStart = offset + 5;
  need(referenceStart + referenceLength + 1);
  const chainReference = bytesToHex(bytes.slice(referenceStart, referenceStart + referenceLength));
  const addressLengthOffset = referenceStart + referenceLength;
  const addressLength = bytes[addressLengthOffset] ?? 0;
  const addressStart = addressLengthOffset + 1;
  need(addressStart + addressLength);

  let chainId: number | null = null;
  if (chainType === EVM_CHAIN_TYPE) {
    if (referenceLength === 0 || referenceLength > 6) {
      throw new InteropAddressError("invalid EVM chain reference length");
    }
    chainId = Number(BigInt(chainReference));
  }

  let address: Address | null = null;
  if (addressLength > 0) {
    if (chainType === EVM_CHAIN_TYPE && addressLength !== 20) {
      throw new InteropAddressError("EVM address must be 20 bytes");
    }
    address =
      addressLength === 20
        ? getAddress(bytesToHex(bytes.slice(addressStart, addressStart + addressLength)))
        : (bytesToHex(bytes.slice(addressStart, addressStart + addressLength)) as Address);
  }

  return {
    entry: { version, chainType, chainReference, chainId, address },
    next: addressStart + addressLength,
  };
}

/** Decodes exactly one interoperable address; trailing bytes are an error. */
export function decodeInteropAddress(hex: Hex): InteropAddress {
  if (!isHex(hex)) throw new InteropAddressError("not a hex string");
  const bytes = hexToBytes(hex);
  const { entry, next } = decodeInteropAddressAt(bytes, 0);
  if (next !== bytes.length) throw new InteropAddressError("trailing bytes after address");
  return entry;
}

/**
 * Decodes an ENSIP-31 `payment-preference` value: zero or more entries concatenated without
 * delimiters. If any entry is malformed the whole record is rejected (ENSIP-31).
 */
export function decodePaymentPreference(data: Hex): InteropAddress[] {
  if (!isHex(data)) throw new InteropAddressError("not a hex string");
  const bytes = hexToBytes(data);
  const entries: InteropAddress[] = [];
  let offset = 0;
  while (offset < bytes.length) {
    const { entry, next } = decodeInteropAddressAt(bytes, offset);
    entries.push(entry);
    offset = next;
  }
  return entries;
}

/** ENSIP-25 text record key: `agent-registration[<registry>][<agentId>]`. */
export function agentRegistrationKey(registry: Hex, agentId: string | bigint): string {
  const id = String(agentId);
  if (id.length === 0 || id.includes("[") || id.includes("]")) {
    throw new InteropAddressError("invalid agent id for an ENSIP-25 key");
  }
  return `agent-registration[${registry.toLowerCase()}][${id}]`;
}
