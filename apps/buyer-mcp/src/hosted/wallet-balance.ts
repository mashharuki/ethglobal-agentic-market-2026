import { buyerAsset } from "@fetchdog/shared";
import { z } from "zod";

const accountSchema = z.object({
  account: z.string(),
  balance: z.object({ balance: z.number().int().nonnegative() }),
});
const tokensSchema = z.object({
  tokens: z.array(z.object({ token_id: z.string(), balance: z.number().int().nonnegative() })),
});

async function readBalance(base: string, address: string, request: typeof fetch) {
  const options = { cache: "no-store" as const, signal: AbortSignal.timeout(5000) };
  const r = await request(`${base}/api/v1/accounts/${address}`, options);
  if (r.status === 404)
    return { accountId: null, hbarTinybar: 0, associated: false, usdcAtomic: "0" };
  if (!r.ok) throw Error("Mirror Node unavailable");
  const account = accountSchema.parse(await r.json());
  const t = await request(
    `${base}/api/v1/accounts/${account.account}/tokens?token.id=${buyerAsset}`,
    options,
  );
  if (!t.ok) throw Error("Mirror Node unavailable");
  const entry = tokensSchema
    .parse(await t.json())
    .tokens.find((token) => token.token_id === buyerAsset);
  return {
    accountId: account.account,
    hbarTinybar: account.balance.balance,
    associated: !!entry,
    usdcAtomic: String(entry?.balance ?? 0),
  };
}

export async function walletBalance(
  base: string,
  address: string,
  waitForFirstUsdc: boolean,
  request: typeof fetch = (url, init) => fetch(url, init),
  pause: () => Promise<void> = () => new Promise((resolve) => setTimeout(resolve, 4000)),
) {
  let balance = await readBalance(base, address, request);
  for (let retry = 0; waitForFirstUsdc && balance.usdcAtomic === "0" && retry < 2; retry++) {
    await pause();
    balance = await readBalance(base, address, request);
  }
  return {
    ...balance,
    ...(waitForFirstUsdc && balance.usdcAtomic === "0"
      ? {
          next: "No positive USDC balance observed yet. If a faucet request was submitted, check wallet_status again before requesting more.",
        }
      : {}),
    hbarFaucet: balance.hbarTinybar ? undefined : "https://portal.hedera.com/faucet",
    usdcFaucet: balance.usdcAtomic === "0" ? "https://faucet.circle.com/" : undefined,
  };
}
