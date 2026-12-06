import { PrivyClient } from "@privy-io/node";
import type { Hex } from "viem";
import type { Env } from "./session.ts";

export function privyClient(env: Env) {
  if (
    !env.PRIVY_APP_ID ||
    !env.PRIVY_APP_SECRET ||
    !env.PRIVY_AUTHORIZATION_KEY ||
    !env.PRIVY_SIGNER_ID
  )
    throw Error("Offline signing is not configured");
  return new PrivyClient({
    appId: env.PRIVY_APP_ID,
    appSecret: env.PRIVY_APP_SECRET,
    maxRetries: 0,
    fetch: (url, init) => fetch(url, init),
  });
}

export async function prepareDelegation(
  env: Env,
  walletId: string,
  address: string,
  expires: number,
  session: string,
  owner: string,
) {
  const privy = privyClient(env);
  const [wallet, user] = await Promise.all([
    privy.wallets().get(walletId),
    privy.users()._get(owner),
  ]);
  if (
    !user.linked_accounts.some(
      (a) =>
        a.type === "wallet" &&
        "id" in a &&
        a.id === walletId &&
        a.address.toLowerCase() === address.toLowerCase(),
    )
  )
    throw Error("Wallet mismatch");
  const signers = wallet.additional_signers ?? [];
  const replace = signers.some((s) => s.signer_id === env.PRIVY_SIGNER_ID);
  // addSigners appends. Replace only a single existing FetchDog signer on renewal.
  if (replace && signers.length !== 1) throw Error("Multiple existing signers");
  if (wallet.chain_type !== "ethereum" || wallet.address.toLowerCase() !== address.toLowerCase())
    throw Error("Wallet mismatch");
  const policy = await privy.policies().create({
    version: "1.0",
    name: "FetchDog timed purchase",
    chain_type: "ethereum",
    idempotency_key: session,
    rules: [
      {
        name: "Sign until budget expires",
        method: "secp256k1_sign",
        action: "ALLOW",
        conditions: [
          {
            field_source: "system",
            field: "current_unix_timestamp",
            operator: "lt",
            value: String(Math.floor(expires / 1000)),
          },
        ],
      },
    ],
  });
  return { signerId: env.PRIVY_SIGNER_ID, policyId: policy.id, replace };
}

export async function checkDelegation(env: Env, walletId: string, policyId: string) {
  const wallet = await privyClient(env).wallets().get(walletId);
  const signers = wallet.additional_signers?.filter((s) => s.signer_id === env.PRIVY_SIGNER_ID);
  const policies = signers?.[0]?.override_policy_ids;
  return signers?.length === 1 && policies?.length === 1 && policies[0] === policyId;
}

export async function signDelegatedHash(
  env: Env,
  walletId: string,
  hash: Hex,
  expires: number,
): Promise<Hex> {
  const privy = privyClient(env);
  const response = await privy
    .wallets()
    .ethereum()
    .signSecp256k1(walletId, {
      params: { hash },
      authorization_context: { authorization_private_keys: [env.PRIVY_AUTHORIZATION_KEY ?? ""] },
      request_expiry: expires,
    });
  if (!/^0x(?:[a-f0-9]{128}|[a-f0-9]{130})$/i.test(response.signature))
    throw Error("Invalid signature");
  return response.signature as Hex;
}
