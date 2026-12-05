import { authorFeeConsent, authorFeeTarget, authorLabel } from "@fetchdog/shared";
import {
  type Address,
  createPublicClient,
  type Hex,
  http,
  keccak256,
  recoverMessageAddress,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { hederaTestnet } from "viem/chains";
import { z } from "zod";

const request = z.object({
  label: authorLabel,
  wallet: z
    .string()
    .regex(/^0x[0-9a-fA-F]{40}$/)
    .transform((v) => v.toLowerCase() as Address),
  signature: z.custom<Hex>((v) => typeof v === "string" && /^0x[0-9a-fA-F]{130}$/.test(v)),
});
type Grant = { raw_tx: Hex; wallet: Address; state: "pending" | "confirmed" | "reverted" };
export interface FeeSponsor {
  prepare(wallet: Address): Promise<{ raw: Hex; nonce: number; signer: Address } | null>;
  submit(raw: Hex): Promise<Grant["state"]>;
}
export function createFeeSponsor(
  env: CloudflareBindings & { HEDERA_FEE_SPONSOR_KEY?: Hex },
): FeeSponsor | undefined {
  const key = env.HEDERA_FEE_SPONSOR_KEY;
  if (!key) return;
  const account = privateKeyToAccount(key);
  const transport = http("https://testnet.hashio.io/api");
  const client = createPublicClient({ chain: hederaTestnet, transport });
  return {
    async prepare(to) {
      if ((await client.getChainId()) !== 296) throw Error("unexpected network");
      const balance = await client.getBalance({ address: to });
      if (balance >= authorFeeTarget) return null;
      const tinybar = 10n ** 10n;
      const value = ((authorFeeTarget - balance + tinybar - 1n) / tinybar) * tinybar;
      const [estimate, gasPrice, nonce, funds] = await Promise.all([
        client.estimateGas({ account: account.address, to, value }),
        client.getGasPrice(),
        client.getTransactionCount({ address: account.address, blockTag: "pending" }),
        client.getBalance({ address: account.address }),
      ]);
      const gas = (estimate * 12n) / 10n;
      const fee = gas * gasPrice;
      if (fee > 2n * 10n ** 18n || funds < value + fee) throw Error("sponsor budget unavailable");
      const raw = await account.signTransaction({
        type: "legacy",
        chainId: hederaTestnet.id,
        to,
        value,
        gas,
        gasPrice,
        nonce,
      });
      return { raw, nonce, signer: account.address };
    },
    async submit(raw) {
      const hash = keccak256(raw);
      const receipt = await client.getTransactionReceipt({ hash }).catch((e: Error) => {
        if (e.name === "TransactionReceiptNotFoundError") return null;
        throw e;
      });
      if (receipt) return receipt.status === "success" ? "confirmed" : "reverted";
      const known = await client.getTransaction({ hash }).catch((e: Error) => {
        if (e.name === "TransactionNotFoundError") return null;
        throw e;
      });
      if (!known) await client.sendRawTransaction({ serializedTransaction: raw });
      return "pending";
    },
  };
}
const notReady = { code: 503, body: { error: "sponsor_unavailable" } } as const;
const pending = { code: 202, body: { stage: "funding" } } as const;
const ready = { code: 200, body: { stage: "funded" } } as const;
async function settle(db: D1Database, sponsor: FeeSponsor, row: Grant) {
  let state = row.state;
  if (state === "pending") {
    state = await sponsor.submit(row.raw_tx);
    if (state !== "pending")
      await db
        .prepare("UPDATE author_fee_grants SET state=? WHERE wallet=? AND state='pending'")
        .bind(state, row.wallet)
        .run();
  }
  return state === "confirmed" ? ready : state === "pending" ? pending : notReady;
}
export async function resumeFeeGrants(db: D1Database, sponsor: FeeSponsor) {
  const rows = await db
    .prepare("SELECT * FROM author_fee_grants WHERE state='pending' ORDER BY nonce LIMIT 3")
    .all<Grant>();
  for (const row of rows.results) await settle(db, sponsor, row);
}
export async function sponsorRegistration(
  db: D1Database,
  sponsor: FeeSponsor | undefined,
  author: string,
  body: unknown,
) {
  const parsed = request.safeParse(body);
  if (!parsed.success) return { code: 400, body: { error: "invalid_registration" } } as const;
  if (!sponsor) return notReady;
  const { wallet, signature, label } = parsed.data;
  const name = label + ".fetchdog.eth";
  const hold = await db
    .prepare(
      "SELECT 1 FROM author_name_holds WHERE author_id=? AND name=? AND expires_at>unixepoch()",
    )
    .bind(author, name)
    .first();
  if (!hold) return { code: 409, body: { error: "hold_required" } } as const;
  const recovered = await recoverMessageAddress({
    message: authorFeeConsent(author, name, wallet),
    signature,
  }).catch(() => null);
  if (recovered?.toLowerCase() !== wallet)
    return { code: 422, body: { error: "wallet_mismatch" } } as const;
  const find = () =>
    db
      .prepare("SELECT * FROM author_fee_grants WHERE author_id=? AND wallet=?")
      .bind(author, wallet)
      .first<Grant>();
  try {
    let row = await find();
    if (!row) {
      const used = await db
        .prepare("SELECT 1 FROM author_fee_grants WHERE author_id=? OR wallet=?")
        .bind(author, wallet)
        .first();
      if (used) return notReady;
      const tx = await sponsor.prepare(wallet);
      if (!tx) return ready;
      await db
        .prepare(`INSERT OR IGNORE INTO author_fee_grants(author_id,wallet,signer,nonce,raw_tx)
        SELECT ?,?,?,?,? WHERE (SELECT COUNT(*) FROM author_fee_grants WHERE created_at>unixepoch()-86400)<10
        AND EXISTS(SELECT 1 FROM author_name_holds WHERE author_id=? AND name=? AND expires_at>unixepoch())`)
        .bind(author, wallet, tx.signer, tx.nonce, tx.raw, author, name)
        .run();
      row = await find();
      if (!row) return notReady;
    }
    return await settle(db, sponsor, row);
  } catch {
    return notReady;
  }
}
