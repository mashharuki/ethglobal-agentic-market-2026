import { expect, it, vi } from "vitest";
import { confirmDelegation, embeddedWalletId } from "../../../apps/web/src/buyer/delegation.ts";

it("finds the embedded wallet with an ID when an older linked record has none", () => {
  const a = { type: "wallet", address: "0xab", walletClientType: "privy", chainType: "ethereum" };
  expect(
    embeddedWalletId(
      [
        a,
        { ...a, walletClientType: "metamask", id: "external" },
        { ...a, address: "0xcd", id: "other" },
        { ...a, id: "reader" },
      ],
      "0xAB",
    ),
  ).toBe("reader");
  expect(embeddedWalletId([a], "0xab")).toBeUndefined();
});

it("rechecks only a pending policy and propagates other activation failures", async () => {
  const pending = vi
    .fn()
    .mockRejectedValueOnce(Error("delegation_missing"))
    .mockResolvedValue(undefined);
  await confirmDelegation(pending);
  expect(pending).toHaveBeenCalledTimes(2);
  const denied = vi.fn().mockRejectedValue(Error("session_expired"));
  await expect(confirmDelegation(denied)).rejects.toThrow("session_expired");
  expect(denied).toHaveBeenCalledTimes(1);
});
