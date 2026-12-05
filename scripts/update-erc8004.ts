// Points a seller's ERC-8004 registration at its new ENS name (and, once it exists, its public MCP
// endpoint): rebuilds the registration file from the current one and calls `setAgentURI` (T041).
// `update-erc8004 --agent-id 234 --name alice.fetchdog.eth [--endpoint https://.../mcp]`
//
//   (default)  read-only: shows the new registration file and simulates the transaction.
//   --execute  sends it on Hedera Testnet. Needs OPERATOR_HEDERA_PRIVATE_KEY in the environment
//              (never printed); the key must belong to the agent's owner.
//
// Arguments: --agent-id <n>  --name <ens name>  [--endpoint <https URL ending in /mcp>]
//            [--rpc <Hedera JSON-RPC URL>, default https://testnet.hashio.io/api]
//            [--mirror <Mirror Node URL>, default https://testnet.mirrornode.hedera.com]

import {
  createPublicClient,
  createWalletClient,
  defineChain,
  type Hex,
  http,
  parseAbi,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import {
  createMirrorClient,
  HEDERA_TESTNET_ERC8004_REGISTRY,
  normalizeEnsName,
  readAgent,
} from "../packages/shared/src/index.ts";
import { buildRegistrationFile, decodeDataUri, toDataUri } from "./lib/erc8004-file.ts";
import { safeErrorText } from "./lib/safe-error.ts";

const args = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const at = args.indexOf(`--${name}`);
  return at === -1 ? undefined : args[at + 1];
};

function fail(message: string): never {
  throw new Error(message);
}

const registryAbi = parseAbi(["function setAgentURI(uint256 agentId, string newURI)"]);

async function main(): Promise<void> {
  const agentId = BigInt(flag("agent-id") ?? fail("--agent-id is required"));
  const ensName = normalizeEnsName(flag("name") ?? fail("--name is required"));
  const endpoint = flag("endpoint");
  if (endpoint !== undefined && !/^https:\/\/\S+\/mcp$/.test(endpoint)) {
    fail("--endpoint must be an https URL ending in /mcp");
  }
  const rpc = flag("rpc") ?? "https://testnet.hashio.io/api";
  const mirror = createMirrorClient(flag("mirror") ?? "https://testnet.mirrornode.hedera.com");
  const registry = HEDERA_TESTNET_ERC8004_REGISTRY;

  const agent = await readAgent(mirror, registry, agentId);
  console.log(`agent ${agentId}: owner ${agent.owner}, wallet ${agent.agentWallet}`);
  const current = decodeDataUri(agent.tokenUri);
  const next = buildRegistrationFile(current, {
    ensName,
    ...(endpoint === undefined ? {} : { mcpEndpoint: endpoint }),
    agentId: Number(agentId),
    registry: registry.address,
    chainId: registry.chainId,
  });
  console.log(`current services: ${JSON.stringify(current.services)}`);
  console.log(`new services:     ${JSON.stringify(next.services)}`);
  if (JSON.stringify(next) === JSON.stringify(current)) {
    console.log("already up to date: nothing to send");
    return;
  }

  const chain = defineChain({
    id: registry.chainId,
    name: "Hedera Testnet",
    nativeCurrency: { name: "HBAR", symbol: "HBAR", decimals: 18 },
    rpcUrls: { default: { http: [rpc] } },
  });
  const client = createPublicClient({ chain, transport: http(rpc) });
  const execute = args.includes("--execute");
  const account = execute
    ? privateKeyToAccount(
        (process.env.OPERATOR_HEDERA_PRIVATE_KEY ??
          fail("OPERATOR_HEDERA_PRIVATE_KEY is required for --execute")) as Hex,
      )
    : null;
  if (account !== null && account.address.toLowerCase() !== agent.owner.toLowerCase()) {
    fail(`the key is ${account.address}, not the agent's owner (${agent.owner})`);
  }

  const request = {
    address: registry.address,
    abi: registryAbi,
    functionName: "setAgentURI",
    args: [agentId, toDataUri(next)],
    account: account?.address ?? agent.owner,
  } as const;
  const simulated = await client.simulateContract(request);
  if (account === null) {
    console.log("plan only: the transaction simulates successfully; nothing was sent");
    return;
  }
  const wallet = createWalletClient({ account, chain, transport: http(rpc) });
  const hash = await wallet.writeContract({ ...simulated.request, account });
  console.log(`sent: https://hashscan.io/testnet/transaction/${hash}`);
  const receipt = await client.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") fail(`the transaction failed on chain: ${hash}`);
  console.log("done. Check it with: register-seller --verify, or read tokenURI again");
}

main().catch((error: unknown) => {
  console.error(safeErrorText(error));
  process.exitCode = 1;
});
