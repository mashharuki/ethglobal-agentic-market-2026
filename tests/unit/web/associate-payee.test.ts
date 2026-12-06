import { afterEach, expect, it, vi } from "vitest";
import { associatePayee } from "../../../apps/web/src/author/associate.ts";
import { inspectBuyerAccount } from "../../../apps/web/src/purchase/account.ts";
import { associateWithWallet } from "../../../apps/web/src/purchase/activate.ts";

vi.mock("../../../apps/web/src/purchase/account.ts");
vi.mock("../../../apps/web/src/purchase/activate.ts");
afterEach(() => vi.resetAllMocks());

const account = {
  kind: "ready",
  accountId: "0.0.7",
  publicKey: "public-key",
  balanceAtomic: "0",
  associated: false,
} as const;
const sign = vi.fn();
const run = () =>
  associatePayee("https://mirror.example", "0x1234", account.accountId, "0.0.429274", sign);

it("associates the configured asset only for the registered payee", async () => {
  vi.mocked(inspectBuyerAccount).mockResolvedValue(account);
  await run();
  expect(associateWithWallet).toHaveBeenCalledWith({
    accountId: account.accountId,
    publicKey: account.publicKey,
    tokenId: "0.0.429274",
    signHash: sign,
  });
});
it("skips the signature when already associated", async () => {
  vi.mocked(inspectBuyerAccount).mockResolvedValue({ ...account, associated: true });
  await run();
  expect(associateWithWallet).not.toHaveBeenCalled();
});
it("refuses to sign for another wallet", async () => {
  vi.mocked(inspectBuyerAccount).mockResolvedValue({ ...account, accountId: "0.0.8" });
  await expect(run()).rejects.toThrow("wallet_mismatch");
  expect(associateWithWallet).not.toHaveBeenCalled();
});
