import { describe, expect, it } from "vitest";
import { createSpendLedger, type SpendStore } from "../../../apps/buyer-mcp/src/ledger/spend";

const memoryStore = (): SpendStore & { lines: string[] } => {
  const lines: string[] = [];
  return {
    lines,
    read: async () => lines.join("\n"),
    append: async (line) => {
      lines.push(line);
    },
  };
};

const entry = (orderId: string, amountAtomic = "10000") => ({
  orderId,
  articleId: "a1",
  version: 1,
  amountAtomic,
  transactionId: "0.0.5005-1796400000-000000001",
  at: "2026-12-05T10:00:00.000Z",
});

describe("spend ledger (FR-013, R-07)", () => {
  it("starts empty: nothing spent, the whole budget remains", async () => {
    const ledger = createSpendLedger(memoryStore());
    expect(await ledger.totalSpent()).toBe(0n);
    expect(await ledger.remaining("20000")).toBe(20000n);
  });

  it("records one line per order and reduces the remaining budget", async () => {
    const store = memoryStore();
    const ledger = createSpendLedger(store);
    await ledger.record(entry("o1"));
    expect(store.lines).toHaveLength(1);
    expect(await ledger.totalSpent()).toBe(10000n);
    expect(await ledger.remaining("20000")).toBe(10000n);
  });

  it("counts an order once, even if it is recorded twice", async () => {
    const ledger = createSpendLedger(memoryStore());
    await ledger.record(entry("o1"));
    await ledger.record(entry("o1"));
    expect(await ledger.totalSpent()).toBe(10000n);
  });

  it("never reports a negative remaining budget", async () => {
    const ledger = createSpendLedger(memoryStore());
    await ledger.record(entry("o1", "50000"));
    expect(await ledger.remaining("20000")).toBe(0n);
  });

  it("ignores damaged lines instead of failing the purchase, and keeps the good ones", async () => {
    const store = memoryStore();
    store.lines.push("{not json", JSON.stringify(entry("o2")));
    expect(await createSpendLedger(store).totalSpent()).toBe(10000n);
  });

  it("holds nothing but order facts: no key and no code", async () => {
    const store = memoryStore();
    await createSpendLedger(store).record(entry("o1"));
    expect(Object.keys(JSON.parse(store.lines[0] ?? "{}")).sort()).toEqual(
      ["amountAtomic", "articleId", "at", "orderId", "transactionId", "version"].sort(),
    );
  });
});
