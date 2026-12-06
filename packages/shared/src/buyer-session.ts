// Browser and remote MCP receive different capabilities. Only the browser can derive both.
export const hostedBuyerUrl = "https://fetchdog-buyer-mcp.avp-104-106-107-a78.workers.dev";
export const buyerAsset = "0.0.429274";
export function budgetConsent(
  id: string,
  address: string,
  amount: number,
  association: boolean,
  expires: number,
  walletId?: string,
) {
  return [
    "FetchDog · Hedera Testnet",
    "Connect this wallet to Claude Code",
    address,
    ...(walletId ? [`Offline purchase signer for Privy wallet: ${walletId}`] : []),
    `USDC budget (six decimals): ${amount}`,
    `Allow one USDC association: ${association}`,
    `Expires: ${new Date(expires).toISOString()}`,
    `Session: ${id}`,
  ].join("\n");
}
