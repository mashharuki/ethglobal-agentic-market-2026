import { createEnsReader, type EnsReader } from "@fetchdog/shared";
import { createPublicClient, http } from "viem";
import { sepolia } from "viem/chains";

/** Read-only ENS access on Sepolia (names and agent identity live there). */
export function createSepoliaEnsReader(rpcUrl: string): EnsReader {
  return createEnsReader(createPublicClient({ chain: sepolia, transport: http(rpcUrl) }));
}
