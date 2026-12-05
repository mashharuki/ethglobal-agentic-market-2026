// Registers a seller's ENS name under the operator's parent name and writes its records (T041,
// FR-026). `register-seller --name alice.fetchdog.eth ...`
//
//   --plan     (default) read-only: shows what is already done and what would be sent, and
//              simulates the next transaction. Needs no key.
//   --verify   read-only: resolves the name the way the buyer does and prints the result.
//   --execute  sends the missing transactions on Sepolia, one at a time, waiting for each.
//              Needs OPERATOR_SEPOLIA_PRIVATE_KEY in the environment (never printed).
//
// Each step checks the chain first, so running again after a stop continues where it ended and
// never creates a name or a registry twice.
//
// Arguments: --name <label>.<parent>.eth  --agent-id <n>  --pay-to <0x EVM address of the payee>
//            [--endpoint <https URL of /mcp>]  [--usdc 0.0.429274]  [--rpc <url>]
// Environment: SEPOLIA_RPC_URL (or --rpc), OPERATOR_SEPOLIA_PRIVATE_KEY (only for --execute).
// The ERC-8004 registration on Hedera is updated separately and is not touched here.

import {
  type Address,
  createPublicClient,
  createWalletClient,
  encodeFunctionData,
  type Hex,
  http,
  isAddress,
  keccak256,
  parseEventLogs,
  stringToHex,
  toHex,
  zeroAddress,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { resolveSeller } from "../apps/buyer-mcp/src/discovery/resolveSeller.ts";
import {
  createEnsReader,
  createMirrorClient,
  HEDERA_TESTNET_ERC8004_REGISTRY,
} from "../packages/shared/src/index.ts";
import {
  ENSV2_SEPOLIA,
  ethRegistryAbi,
  permissionedResolverAbi,
  ROLES_ALL,
  sellerRecordCalls,
  splitSellerName,
  userRegistryAbi,
  userRegistrySalt,
  verifiableFactoryAbi,
} from "./lib/ensv2.ts";
import { safeErrorText } from "./lib/safe-error.ts";

const args = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const at = args.indexOf(`--${name}`);
  return at === -1 ? undefined : args[at + 1];
};
const has = (name: string) => args.includes(`--${name}`);

function fail(message: string): never {
  throw new Error(message);
}

/** `0.0.429274` -> the token's long-zero EVM address. */
function evmAddressForHederaId(id: string): Address {
  const match = /^0\.0\.(\d+)$/.exec(id);
  if (!match) fail(`not a Hedera id: ${id}`);
  return `0x${BigInt(match[1] ?? "0")
    .toString(16)
    .padStart(40, "0")}`;
}

async function main(): Promise<void> {
  const { label, parent, name } = splitSellerName(flag("name") ?? fail("--name is required"));
  const rpc =
    flag("rpc") ?? process.env.SEPOLIA_RPC_URL ?? fail("SEPOLIA_RPC_URL or --rpc is required");
  const client = createPublicClient({ chain: sepolia, transport: http(rpc) });

  if (has("verify")) {
    const mirrorUrl = process.env.HEDERA_MIRROR_NODE_URL ?? "https://testnet.mirrornode.hedera.com";
    const result = await resolveSeller(
      { ens: createEnsReader(client), mirror: createMirrorClient(mirrorUrl), paymentChainId: 296 },
      name,
    );
    console.log(JSON.stringify(result, null, 2));
    process.exitCode = result.kind === "resolved" ? 0 : 1;
    return;
  }

  const agentId = flag("agent-id") ?? fail("--agent-id is required");
  const payToArg = flag("pay-to") ?? fail("--pay-to is required");
  if (!isAddress(payToArg)) fail("--pay-to must be an EVM address");
  const endpoint = flag("endpoint");
  if (endpoint !== undefined && !/^https:\/\/\S+\/mcp$/.test(endpoint))
    fail("--endpoint must be an https URL ending in /mcp");
  const usdc = evmAddressForHederaId(flag("usdc") ?? "0.0.429274");

  const execute = has("execute");
  const registry = ENSV2_SEPOLIA.ethRegistry;
  const parentId = BigInt(keccak256(toHex(parent)));
  const parentToken = await client.readContract({
    address: registry,
    abi: ethRegistryAbi,
    functionName: "getTokenId",
    args: [parentId],
  });
  const parentOwner = await client.readContract({
    address: registry,
    abi: ethRegistryAbi,
    functionName: "ownerOf",
    args: [parentToken],
  });
  const parentExpiry = await client.readContract({
    address: registry,
    abi: ethRegistryAbi,
    functionName: "getExpiry",
    args: [parentId],
  });
  console.log(
    `parent ${parent}.eth: owner ${parentOwner}, expires ${new Date(Number(parentExpiry) * 1000).toISOString()}`,
  );

  const account = execute
    ? privateKeyToAccount(
        (process.env.OPERATOR_SEPOLIA_PRIVATE_KEY ??
          fail("OPERATOR_SEPOLIA_PRIVATE_KEY is required for --execute")) as Hex,
      )
    : null;
  if (account !== null && account.address.toLowerCase() !== parentOwner.toLowerCase()) {
    fail(`the operator key is ${account.address}, not the owner of ${parent}.eth (${parentOwner})`);
  }
  const sender: Address =
    account?.address ?? (flag("sender") as Address | undefined) ?? parentOwner;
  const wallet =
    account === null ? null : createWalletClient({ account, chain: sepolia, transport: http(rpc) });

  /** Simulates, then (only with --execute) sends and waits. Returns the receipt, or null if only planned. */
  async function send(step: string, request: Parameters<typeof client.simulateContract>[0]) {
    const simulated = await client.simulateContract({ ...request, account: sender } as never);
    if (wallet === null) {
      console.log(`  [plan] ${step}: simulation succeeds`);
      return null;
    }
    const hash = await wallet.writeContract({
      ...simulated.request,
      account: wallet.account,
    } as never);
    console.log(`  [sent] ${step}: https://sepolia.etherscan.io/tx/${hash}`);
    const receipt = await client.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") fail(`${step} failed on chain: ${hash}`);
    return receipt;
  }

  const deployProxy = async (
    step: string,
    implementation: Address,
    salt: bigint,
    data: Hex,
  ): Promise<Address | null> => {
    const receipt = await send(step, {
      address: ENSV2_SEPOLIA.verifiableFactory,
      abi: verifiableFactoryAbi,
      functionName: "deployProxy",
      args: [implementation, salt, data],
    });
    if (receipt === null) return null;
    const [log] = parseEventLogs({
      abi: verifiableFactoryAbi,
      eventName: "ProxyDeployed",
      logs: receipt.logs,
    });
    return log?.args.proxyAddress ?? fail("no ProxyDeployed event in the receipt");
  };
  const grants = [{ account: sender, roleBitmap: ROLES_ALL }] as const;

  // 1. The parent needs a UserRegistry to hold its subnames.
  let subregistry = await client.readContract({
    address: registry,
    abi: ethRegistryAbi,
    functionName: "getSubregistry",
    args: [parent],
  });
  if (subregistry === zeroAddress) {
    console.log(`1. ${parent}.eth has no subregistry yet`);
    const deployed = await deployProxy(
      "deploy the UserRegistry",
      ENSV2_SEPOLIA.userRegistryImpl,
      userRegistrySalt(`${parent}.eth`),
      encodeFunctionData({ abi: userRegistryAbi, functionName: "initialize", args: [grants] }),
    );
    if (deployed === null) {
      console.log("   (the next steps depend on this one; run with --execute)");
      return;
    }
    await send("link it to the parent", {
      address: registry,
      abi: ethRegistryAbi,
      functionName: "setSubregistry",
      args: [parentToken, deployed],
    });
    await send("set its parent", {
      address: deployed,
      abi: userRegistryAbi,
      functionName: "setParent",
      args: [registry, parent],
    });
    subregistry = deployed;
  } else {
    console.log(`1. ${parent}.eth subregistry: ${subregistry} (done)`);
  }

  // 2 and 3. The seller's own resolver, then the name itself.
  const owner = await client.readContract({
    address: subregistry,
    abi: userRegistryAbi,
    functionName: "findOwner",
    args: [label],
  });
  let resolver = await client.readContract({
    address: subregistry,
    abi: userRegistryAbi,
    functionName: "getResolver",
    args: [label],
  });
  if (owner === zeroAddress) {
    console.log(`2. ${name} is not registered`);
    const deployed = await deployProxy(
      "deploy the seller's own resolver",
      ENSV2_SEPOLIA.permissionedResolverImpl,
      BigInt(keccak256(stringToHex(`seller-resolver:${name}`))),
      encodeFunctionData({
        abi: permissionedResolverAbi,
        functionName: "initialize",
        args: [grants, []],
      }),
    );
    if (deployed === null) {
      console.log("   (the next steps depend on this one; run with --execute)");
      return;
    }
    resolver = deployed;
    await send("register the name", {
      address: subregistry,
      abi: userRegistryAbi,
      functionName: "register",
      args: [label, sender, zeroAddress, resolver, ROLES_ALL, parentExpiry],
    });
  } else {
    console.log(`2. ${name} owner ${owner}, resolver ${resolver} (done)`);
  }

  // 4. The records. Writing the same values again is harmless.
  const calls = sellerRecordCalls({
    name,
    ...(endpoint === undefined ? {} : { endpoint }),
    payTo: payToArg,
    usdcEvmAddress: usdc,
    registry: HEDERA_TESTNET_ERC8004_REGISTRY.address,
    agentId,
  });
  console.log(
    `4. records: ${calls.length} (${endpoint === undefined ? "no endpoint yet" : "with endpoint"})`,
  );
  await send("write the records", {
    address: resolver,
    abi: permissionedResolverAbi,
    functionName: "multicall",
    args: [calls],
  });
  console.log(
    execute
      ? `done. Check it: register-seller --name ${name} --verify`
      : "plan only: nothing was sent",
  );
}

main().catch((error: unknown) => {
  console.error(safeErrorText(error));
  process.exitCode = 1;
});
