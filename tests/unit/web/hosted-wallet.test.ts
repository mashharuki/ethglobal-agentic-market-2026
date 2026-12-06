import { expect, it, vi } from "vitest";
import { type Session, serveWallet } from "../../../apps/web/src/buyer/session.ts";
import { inspectBuyerAccount } from "../../../apps/web/src/purchase/account.ts";
import { buyWithWallet } from "../../../apps/web/src/purchase/buy.ts";

vi.mock("../../../apps/web/src/purchase/account.ts");
vi.mock("../../../apps/web/src/purchase/buy.ts");
it("executes only one purchase under a one-article budget even if two jobs arrive at the wallet", async () => {
  const session: Session = {
    secret: "browser",
    address: "0x1",
    expires: Date.now() + 60000,
    remaining: 10000,
    association: false,
    active: true,
  };
  const sign = vi.fn(async () => "0xaa" as const);
  vi.mocked(inspectBuyerAccount).mockResolvedValue({
    kind: "ready",
    accountId: "0.0.123",
    publicKey: "key",
    balanceAtomic: "20000",
    associated: true,
  });
  vi.mocked(buyWithWallet).mockImplementation(async ({ signHash }) => {
    await signHash("0x01");
    return { stopped: true, reason: "uncertain settlement" };
  });
  const results: { unsigned: boolean }[] = [];
  let claims = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, req: RequestInit) => {
      if (url.endsWith("/claim"))
        return Response.json({
          job: { id: String(++claims), article: "post", version: claims, price: 10000 },
        });
      if (url.endsWith("/finish")) {
        results.push(JSON.parse(String(req.body)));
        if (results.length === 2) session.active = false;
      }
      return Response.json({ ok: true });
    }),
  );
  try {
    await serveWallet(session, sign, () => {});
  } finally {
    vi.unstubAllGlobals();
  }
  expect(sign).toHaveBeenCalledTimes(1);
  expect(results.map((x) => x.unsigned)).toEqual([false, true]);
  expect(session.remaining).toBe(0);
});
