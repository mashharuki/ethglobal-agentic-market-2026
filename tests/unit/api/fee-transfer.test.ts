import { parseEther, parseTransaction, recoverTransactionAddress, toHex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { afterEach, expect, it, vi } from "vitest";
import { createFeeSponsor } from "../../../apps/api/src/authors/fee-sponsor";

afterEach(() => vi.unstubAllGlobals());
it("signs a chain-296 transfer for only the missing HBAR and rejects fees beyond the operator cap", async () => {
  const key = generatePrivateKey(),
    sender = privateKeyToAccount(key).address,
    to = privateKeyToAccount(generatePrivateKey()).address;
  let initial = parseEther("1.5"),
    estimate = 644541;
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    const { id, method, params } = JSON.parse(String(init.body));
    let result: string;
    switch (method) {
      case "eth_chainId":
        result = "0x128";
        break;
      case "eth_getBalance":
        result = toHex(
          params[0].toLowerCase() === sender.toLowerCase() ? parseEther("20") : initial,
        );
        break;
      case "eth_estimateGas":
        result = toHex(estimate);
        break;
      case "eth_gasPrice":
        result = toHex(2020000000000n);
        break;
      case "eth_getTransactionCount":
        result = "0x3";
        break;
      default:
        throw Error(method);
    }
    return Response.json({ jsonrpc: "2.0", id, result });
  });
  const sponsor = createFeeSponsor({ HEDERA_FEE_SPONSOR_KEY: key } as CloudflareBindings & {
    HEDERA_FEE_SPONSOR_KEY: typeof key;
  });
  const tx = await sponsor?.prepare(to);
  if (!tx) throw Error("expected grant");
  expect(
    await recoverTransactionAddress({
      serializedTransaction: tx.raw as import("viem").TransactionSerializedLegacy,
    }),
  ).toBe(sender);
  expect(parseTransaction(tx.raw)).toMatchObject({
    chainId: 296,
    to: to.toLowerCase(),
    value: parseEther("3.5"),
    nonce: 3,
  });
  estimate = 1500000;
  await expect(sponsor?.prepare(to)).rejects.toThrow("budget");
  initial = parseEther("5");
  expect(await sponsor?.prepare(to)).toBeNull();
});
