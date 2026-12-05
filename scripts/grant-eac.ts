// Lets an author change their own sales endpoint and default price, and nothing else (T066, FR-024).
// The seller's name has its own resolver; the operator holds all roles on it and grants the author
// a role for two text records only: `agent-endpoint[mcp]` and `com.fetchdog.price`.
//
//   node scripts/grant-eac.ts --name alice.fetchdog.eth --author 0x...          plan: simulate the grants
//   node scripts/grant-eac.ts --name alice.fetchdog.eth --author 0x... --execute send them
//   node scripts/grant-eac.ts --name alice.fetchdog.eth --author 0x... --check   read-only: what can the
//                                                                              author change right now?
//
// --check simulates writes as the author (an eth_call from the author's address; no key is needed)
// and exits with 1 if an author can change something they must not, or cannot change what they
// should. Other options: --rpc <Sepolia RPC URL>, --keys <comma separated> (default: the two above).
// Needs OPERATOR_SEPOLIA_PRIVATE_KEY only for --execute (never printed).

import {
  type Address,
  createPublicClient,
  createWalletClient,
  type Hex,
  http,
  isAddress,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { flag, has } from "./lib/args.ts";
import { createSender } from "./lib/chain.ts";
import {
  DELEGATED_KEYS,
  dnsEncodeName,
  ENSV2_SEPOLIA,
  eacSetters,
  ethRegistryAbi,
  permissionedResolverAbi,
  splitSellerName,
  userRegistryAbi,
} from "./lib/ensv2.ts";
import { safeErrorText } from "./lib/safe-error.ts";

function need(value: string | undefined, message: string): string {
  if (value === undefined || value === "") throw new Error(message);
  return value;
}

async function main(): Promise<void> {
  const { label, parent, name } = splitSellerName(need(flag("name"), "--name is required"));
  const author = need(flag("author"), "--author is required");
  if (!isAddress(author)) throw new Error("--author must be an EVM address");
  const rpc = need(
    flag("rpc") ?? process.env.SEPOLIA_RPC_URL,
    "SEPOLIA_RPC_URL or --rpc is required",
  );
  const keys = flag("keys")
    ?.split(",")
    .map((k) => k.trim()) ?? [...DELEGATED_KEYS];
  const client = createPublicClient({ chain: sepolia, transport: http(rpc) });

  const subregistry = await client.readContract({
    address: ENSV2_SEPOLIA.ethRegistry,
    abi: ethRegistryAbi,
    functionName: "getSubregistry",
    args: [parent],
  });
  const resolver = await client.readContract({
    address: subregistry,
    abi: userRegistryAbi,
    functionName: "getResolver",
    args: [label],
  });
  console.log(`${name}: resolver ${resolver}, author ${author}`);

  if (has("check")) {
    const target = dnsEncodeName(name);
    /** True if a write as the author would be accepted (simulated; nothing is sent). */
    const allowed = (
      functionName: "setText" | "setAddress",
      callArgs: readonly unknown[],
      on: Address = resolver,
    ) =>
      client
        .simulateContract({
          address: on,
          abi: permissionedResolverAbi,
          functionName,
          args: callArgs,
          account: author,
        } as never)
        .then(
          () => true,
          () => false,
        );
    const checks: [string, boolean, boolean][] = [];
    for (const key of DELEGATED_KEYS) {
      checks.push([`setText ${key}`, true, await allowed("setText", [target, key, "x"])]);
    }
    checks.push(
      [
        "setText agent-context (identity)",
        false,
        await allowed("setText", [target, "agent-context", "x"]),
      ],
      [
        "setText agent-registration[...] (identity link)",
        false,
        await allowed("setText", [target, "agent-registration[0x01][1]", "x"]),
      ],
      [
        "setAddress coin type 0x80000128 (the payee)",
        false,
        await allowed("setAddress", [target, 0x80000128n, author]),
      ],
      [
        "setText agent-endpoint[mcp] on another name's resolver",
        false,
        await allowed(
          "setText",
          [target, "agent-endpoint[mcp]", "x"],
          ENSV2_SEPOLIA.permissionedResolverImpl,
        ),
      ],
    );
    let ok = true;
    for (const [what, expected, actual] of checks) {
      const good = expected === actual;
      ok &&= good;
      console.log(
        `${good ? "OK  " : "FAIL"} ${what}: ${actual ? "allowed" : "refused"} (should be ${expected ? "allowed" : "refused"})`,
      );
    }
    process.exitCode = ok ? 0 : 1;
    return;
  }

  const execute = has("execute");
  const account = execute
    ? privateKeyToAccount(
        need(
          process.env.OPERATOR_SEPOLIA_PRIVATE_KEY,
          "OPERATOR_SEPOLIA_PRIVATE_KEY is required for --execute",
        ) as Hex,
      )
    : null;
  const owner = await client.readContract({
    address: subregistry,
    abi: userRegistryAbi,
    functionName: "findOwner",
    args: [label],
  });
  if (account !== null && account.address.toLowerCase() !== owner.toLowerCase()) {
    throw new Error(`the operator key is ${account.address}, not the owner of ${name} (${owner})`);
  }
  const sender: Address = account?.address ?? owner;
  const wallet =
    account === null ? null : createWalletClient({ account, chain: sepolia, transport: http(rpc) });
  const send = createSender({ client, wallet, sender });
  for (const [index, setter] of eacSetters(name, keys).entries()) {
    await send(`let the author write ${keys[index]}`, {
      address: resolver,
      abi: permissionedResolverAbi,
      functionName: "grantSetterRoles",
      args: [setter, author],
    });
  }
  console.log(execute ? "done. Check it: grant-eac ... --check" : "plan only: nothing was sent");
}

main().catch((error: unknown) => {
  console.error(safeErrorText(error));
  process.exitCode = 1;
});
