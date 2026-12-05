// Associates a Hedera account with the test USDC token, so it can receive and send it. An account
// must be associated before a payment (the buyer's preflight and the seller's payee check both
// stop otherwise). Run once for the payee account and once for the buyer account.
//
//   node scripts/associate-token.ts [--key-env OPERATOR_HEDERA_PRIVATE_KEY] [--token 0.0.429274]
//        shows whether the account is associated (nothing is sent)
//   node scripts/associate-token.ts ... --execute
//        sends the association transaction (costs a small HBAR fee)
//
// --key-env names the environment variable that holds the ECDSA private key of the account
// (default OPERATOR_HEDERA_PRIVATE_KEY, the payee 0.0.11723619; use BUYER_PRIVATE_KEY for the
// buyer). The key is never printed.

import {
  AccountId,
  Client,
  PrivateKey,
  TokenAssociateTransaction,
  TokenId,
} from "@hiero-ledger/sdk";
import { privateKeyToAccount } from "viem/accounts";
import {
  accountIdForEvmAddress,
  createMirrorClient,
  isTokenAssociated,
} from "../packages/shared/src/index.ts";
import { safeErrorText } from "./lib/safe-error.ts";

const args = process.argv.slice(2);
const flag = (name: string, fallback: string): string => {
  const at = args.indexOf(`--${name}`);
  return at === -1 ? fallback : (args[at + 1] ?? fallback);
};

async function main(): Promise<void> {
  const keyEnv = flag("key-env", "OPERATOR_HEDERA_PRIVATE_KEY");
  const token = flag("token", "0.0.429274");
  if (!/^\d+\.\d+\.\d+$/.test(token)) throw new Error("--token must be a Hedera token id");
  const keyHex = (process.env[keyEnv] ?? "").trim().replace(/^0x/i, "");
  if (keyHex === "") throw new Error(`${keyEnv} is not set`);

  const mirror = createMirrorClient("https://testnet.mirrornode.hedera.com");
  const accountId = await accountIdForEvmAddress(
    mirror,
    privateKeyToAccount(`0x${keyHex}`).address,
  );
  if (accountId === null) throw new Error("this key does not belong to a Hedera account");
  console.log(`account ${accountId}`);
  if (await isTokenAssociated(mirror, accountId, token)) {
    return console.log(`already associated with ${token}: nothing to do`);
  }
  console.log(`not associated with ${token}`);
  if (!args.includes("--execute")) return console.log("plan only: use --execute to associate");

  const key = PrivateKey.fromStringECDSA(keyHex);
  const client = Client.forTestnet().setOperator(AccountId.fromString(accountId), key);
  const response = await new TokenAssociateTransaction()
    .setAccountId(AccountId.fromString(accountId))
    .setTokenIds([TokenId.fromString(token)])
    .execute(client);
  const receipt = await response.getReceipt(client);
  console.log(`associated: status ${receipt.status.toString()}`);
  client.close();
}

main().catch((error: unknown) => {
  console.error(safeErrorText(error));
  process.exitCode = 1;
});
