import type { Address, PublicClient, WalletClient } from "viem";

// The send step shared by the scripts that write to Sepolia: simulate first, and only send when a
// wallet (a local account, set up by --execute) is given. A plan run never sends anything.

export function createSender(options: {
  client: PublicClient;
  wallet: WalletClient | null;
  /** The address the simulation runs as (the signer's address when sending). */
  sender: Address;
  explorer?: string;
}) {
  const { client, wallet, sender } = options;
  const explorer = options.explorer ?? "https://sepolia.etherscan.io/tx";
  /** Simulates, then (only with a wallet) sends and waits. Returns the receipt, or null if only planned. */
  return async function send(
    step: string,
    request: Parameters<PublicClient["simulateContract"]>[0],
  ) {
    const simulated = await client.simulateContract({ ...request, account: sender } as never);
    if (wallet === null || wallet.account === undefined) {
      console.log(`  [plan] ${step}: simulation succeeds`);
      return null;
    }
    // The wallet's own account signs locally; passing the simulation's address would make viem ask
    // the node to sign (eth_sendTransaction), which hosted RPCs refuse.
    const hash = await wallet.writeContract({
      ...simulated.request,
      account: wallet.account,
    } as never);
    console.log(`  [sent] ${step}: ${explorer}/${hash}`);
    const receipt = await client.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") throw new Error(`${step} failed on chain: ${hash}`);
    return receipt;
  };
}
