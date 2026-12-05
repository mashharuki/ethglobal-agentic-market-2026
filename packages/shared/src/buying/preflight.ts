import { hederaIdFromLongZeroAddress, isTokenAssociated, type MirrorClient } from "../mirror.ts";
import type { SellerResolution } from "../schemas.ts";

// The five checks of contracts/ens-records.md plus price and budget, run BEFORE anything is signed
// (FR-013, FR-016, SC-005). Any failure means zero signatures and a named reason.

export interface PreflightInput {
  resolution: SellerResolution;
  /** What the 402 asks for. */
  requirement: { asset: string; amount: string; payTo: string; network: string };
  /** The price shown to the buyer (preview / quote). The 402 must ask for exactly this. */
  expectedPriceAtomic: string;
  buyerAccountId: string;
  /** Most the buyer allows for this purchase. */
  maxAmountAtomic: string;
  /** What is left of the buyer's budget, from the local spend ledger. */
  remainingBudgetAtomic: string;
}

type PreflightCheck =
  | "ens_to_registry"
  | "registry_to_ens"
  | "wallet"
  | "asset"
  | "price"
  | "budget"
  | "buyer_association"
  | "payee_association";

export type PreflightResult =
  | { ok: true }
  | { ok: false; failed: { check: PreflightCheck; detail: string }[] };

/** EVM chain id <-> x402 network name, for the one network this product pays on. */
const NETWORK_FOR_CHAIN: Record<number, string> = { 296: "hedera:testnet" };

const isAtomic = (value: string): boolean => /^[0-9]+$/.test(value);

export async function preflight(
  deps: { mirror: MirrorClient },
  input: PreflightInput,
): Promise<PreflightResult> {
  const { resolution, requirement } = input;
  const failed: { check: PreflightCheck; detail: string }[] = [];
  const fail = (check: PreflightCheck, detail: string) => failed.push({ check, detail });

  if (!resolution.identity.ensToRegistry) {
    fail("ens_to_registry", "the ENS name does not carry the agent-registration record");
  }
  if (!resolution.identity.registryToEns) {
    fail("registry_to_ens", "the ERC-8004 registration file does not point back to this ENS name");
  }
  if (!resolution.identity.walletMatchesPayTo) {
    fail("wallet", "the agent wallet in the registry is not the payee named by ENS");
  } else if (requirement.payTo !== resolution.payTo.hederaAccountId) {
    fail("wallet", "the payee in the 402 is not the account the ENS name resolves to");
  }

  const tokenId = hederaIdFromLongZeroAddress(resolution.paymentPreference.asset);
  if (
    tokenId === null ||
    requirement.asset !== tokenId ||
    requirement.network !== NETWORK_FOR_CHAIN[resolution.paymentPreference.chainId]
  ) {
    fail("asset", "the asset or network in the 402 is not the one the seller declared in ENS");
  }

  const amountsValid = [
    requirement.amount,
    input.expectedPriceAtomic,
    input.maxAmountAtomic,
    input.remainingBudgetAtomic,
  ].every(isAtomic);
  if (!amountsValid || requirement.amount !== input.expectedPriceAtomic) {
    fail("price", "the amount in the 402 is not the price shown before buying");
  } else if (
    BigInt(requirement.amount) > BigInt(input.maxAmountAtomic) ||
    BigInt(requirement.amount) > BigInt(input.remainingBudgetAtomic)
  ) {
    fail("budget", "the price is above the purchase limit or the remaining budget");
  }

  // Reads from the Mirror Node only when everything local already agrees.
  if (failed.length === 0 && tokenId !== null) {
    const [buyer, payee] = await Promise.all([
      isTokenAssociated(deps.mirror, input.buyerAccountId, tokenId),
      isTokenAssociated(deps.mirror, requirement.payTo, tokenId),
    ]);
    if (!buyer) fail("buyer_association", "the buyer account has not associated the payment asset");
    if (!payee) fail("payee_association", "the payee account has not associated the payment asset");
  }
  return failed.length === 0 ? { ok: true } : { ok: false, failed };
}
