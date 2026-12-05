// The shape of a purchase receipt and the checks that decide whether it can be shown.

export interface Receipt {
  quote: string;
  title: string;
  version: number;
  author: string;
  priceAtomic: string;
  bodySha256: string;
  hcs: { topicId: string; sequence: number };
  /** Mirror Node form: 0.0.x-seconds-nanos */
  transactionId: string;
}

export const HASHSCAN = "https://hashscan.io/testnet";
const ENTITY_ID = /^\d+\.\d+\.\d+$/;
const TRANSACTION_ID = /^\d+\.\d+\.\d+-\d+-\d{9}$/;

/** 10000 -> "0.01" (test USDC has 6 decimals). */
export function formatUsdc(atomic: string): string {
  const padded = atomic.padStart(7, "0");
  const whole = padded.slice(0, -6);
  const fraction = padded.slice(-6).replace(/0+$/, "");
  return fraction === "" ? whole : `${whole}.${fraction}`;
}

export function isValidReceipt(receipt: Receipt): boolean {
  return (
    receipt.title.trim() !== "" &&
    receipt.author.trim() !== "" &&
    Number.isInteger(receipt.version) &&
    receipt.version >= 1 &&
    /^[0-9]+$/.test(receipt.priceAtomic) &&
    /^[0-9a-f]{64}$/.test(receipt.bodySha256) &&
    ENTITY_ID.test(receipt.hcs.topicId) &&
    receipt.hcs.sequence >= 1 &&
    TRANSACTION_ID.test(receipt.transactionId)
  );
}
