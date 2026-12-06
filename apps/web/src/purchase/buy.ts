import { config } from "../config.ts";
import { executeWalletPurchase, type WalletPurchase } from "./execute.ts";

export function buyWithWallet(input: WalletPurchase) {
  return executeWalletPurchase(input, config);
}
