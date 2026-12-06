import { expect, it, vi } from "vitest";
import { walletBalance } from "../../../apps/buyer-mcp/src/hosted/wallet-balance.ts";

const url = "https://mirror.example";
function mirror(balances: number[]) {
  return vi.fn(async (input: RequestInfo | URL) =>
    String(input).includes("/tokens?")
      ? Response.json({ tokens: [{ token_id: "0.0.429274", balance: balances.shift() }] })
      : Response.json({ account: "0.0.123", balance: { balance: 10 } }),
  );
}
it("returns a snapshot immediately by default", async () => {
  const pause = vi.fn();
  const status = await walletBalance(url, "alice", false, mirror([0]), pause);
  expect(status.usdcAtomic).toBe("0");
  expect(status.associated).toBe(true);
  expect(pause).not.toHaveBeenCalled();
});
it("re-reads until a positive balance is visible", async () => {
  const pause = vi.fn();
  const status = await walletBalance(url, "alice", true, mirror([0, 20000000]), pause);
  expect(status.usdcAtomic).toBe("20000000");
  expect(status.usdcFaucet).toBeUndefined();
  expect(pause).toHaveBeenCalledTimes(1);
});
it("bounds the wait and reports what was actually observed", async () => {
  const pause = vi.fn();
  const status = await walletBalance(url, "alice", true, mirror([0, 0, 0]), pause);
  expect(status.next).toContain("No positive USDC balance observed");
  expect(pause).toHaveBeenCalledTimes(2);
});
it("keeps a Mirror failure distinct from a zero balance", async () => {
  await expect(
    walletBalance(url, "alice", true, async () => new Response(null, { status: 503 })),
  ).rejects.toThrow("Mirror Node unavailable");
});
