interface WalletMetadata {
  type: string;
  address?: string;
  walletClientType?: string;
  chainType?: string;
  id?: string | null;
}

export function embeddedWalletId(accounts: readonly WalletMetadata[], address: string) {
  return (
    accounts.find(
      (a) =>
        a.type === "wallet" &&
        a.walletClientType === "privy" &&
        a.chainType === "ethereum" &&
        a.address?.toLowerCase() === address.toLowerCase() &&
        a.id,
    )?.id ?? undefined
  );
}

// Privy may acknowledge the update before its wallet lookup sees the new policy.
export async function confirmDelegation(check: () => Promise<unknown>) {
  for (const delay of [0, 350, 900]) {
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    try {
      await check();
      return;
    } catch (error) {
      if (!(error instanceof Error && error.message === "delegation_missing")) throw error;
    }
  }
  throw Error("delegation_missing");
}
