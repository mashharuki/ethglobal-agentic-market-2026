import {
  encodeEventTopics,
  type Hex,
  keccak256,
  parseAbi,
  parseTransaction,
  recoverTransactionAddress,
  toHex,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { afterEach, expect, it, vi } from "vitest";
import { registerAgent } from "../../../apps/web/src/author/register-agent";
import {
  authorAgentUri,
  HEDERA_TESTNET_ERC8004_REGISTRY,
} from "../../../packages/shared/src/index";

const rpc = vi.hoisted(() => ({
  getBalance: vi.fn(async () => 100n),
  getChainId: vi.fn(async () => 296),
  getTransactionCount: vi.fn(),
  getGasPrice: vi.fn(async () => 1n),
  estimateGas: vi.fn(async () => 500000n),
  getTransaction: vi.fn(),
  sendRawTransaction: vi.fn(),
  waitForTransactionReceipt: vi.fn(),
  readContract: vi.fn(),
}));
vi.mock("viem", async (importOriginal) => ({
  ...(await importOriginal<typeof import("viem")>()),
  createPublicClient: () => rpc,
}));
afterEach(() => vi.unstubAllGlobals());

it("recovers a Hedera identity after a lost RPC response using the same signed transaction", async () => {
  const data = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
  });
  const account = privateKeyToAccount(generatePrivateKey());
  const registry = HEDERA_TESTNET_ERC8004_REGISTRY.address;
  const author = "did:privy:local",
    name = "writer.fetchdog.eth";
  const sign = vi.fn((hash: Hex) => account.sign({ hash }));
  const sponsorFees = vi.fn(async () => {
    rpc.getBalance.mockResolvedValue(5n * 10n ** 18n);
  });
  rpc.getBalance.mockResolvedValue(0n);
  const submitted = new Map<Hex, Hex>();
  rpc.getTransactionCount.mockImplementation(() => submitted.size);
  rpc.getTransaction.mockImplementation(({ hash }) => {
    if (submitted.has(hash)) return Promise.resolve({ hash });
    return Promise.reject(Object.assign(Error("not found"), { name: "TransactionNotFoundError" }));
  });
  rpc.sendRawTransaction.mockImplementation(async ({ serializedTransaction: raw }) => {
    expect(await recoverTransactionAddress({ serializedTransaction: raw })).toBe(account.address);
    expect(parseTransaction(raw)).toMatchObject({ chainId: 296, to: registry.toLowerCase() });
    submitted.set(keccak256(raw), raw);
    if (submitted.size === 1) throw Error("response lost after acceptance");
    return keccak256(raw);
  });
  rpc.waitForTransactionReceipt.mockResolvedValue({
    status: "success",
    logs: [
      {
        address: registry,
        topics: encodeEventTopics({
          abi: parseAbi([
            "event Transfer(address indexed from,address indexed to,uint256 indexed tokenId)",
          ]),
          eventName: "Transfer",
          args: { from: toHex(0, { size: 20 }), to: account.address, tokenId: 71n },
        }),
        data: "0x",
      },
    ],
  });
  rpc.readContract.mockImplementation(() =>
    submitted.size === 2 ? authorAgentUri(author, name, "71") : authorAgentUri(author, name),
  );
  await expect(registerAgent(author, name, account.address, sign, sponsorFees)).rejects.toThrow(
    "response lost",
  );
  expect(await registerAgent(author, name, account.address, sign, sponsorFees)).toBe("71");
  expect(await registerAgent(author, name, account.address, sign, sponsorFees)).toBe("71");
  expect(sign).toHaveBeenCalledTimes(2);
  expect(sponsorFees).toHaveBeenCalledTimes(1);
  expect(submitted.size).toBe(2);
});
