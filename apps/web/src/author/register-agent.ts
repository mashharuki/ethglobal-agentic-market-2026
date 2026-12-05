import { authorAgentUri, authorFeeTarget, HEDERA_TESTNET_ERC8004_REGISTRY } from "@fetchdog/shared";
import {
  type Address,
  createPublicClient,
  encodeFunctionData,
  type Hex,
  http,
  keccak256,
  parseAbi,
  parseEventLogs,
  recoverAddress,
  serializeTransaction,
  slice,
  toHex,
  zeroAddress,
} from "viem";
import { hederaTestnet } from "viem/chains";
import { toHederaSignature } from "../purchase/signer.ts";

const abi = parseAbi([
  "function register(string agentURI) returns (uint256)",
  "function setAgentURI(uint256 agentId,string newURI)",
  "function tokenURI(uint256 agentId) view returns (string)",
  "event Transfer(address indexed from,address indexed to,uint256 indexed tokenId)",
]);
const registry = HEDERA_TESTNET_ERC8004_REGISTRY.address;
interface Journal {
  raw?: Hex;
  id?: string;
}

/** Write the signed transaction locally before submitting. Reopening the author page can
 * rebroadcast the same bytes, including when the RPC accepted them but its response was lost. */
export async function registerAgent(
  author: string,
  name: string,
  address: Address,
  sign: (hash: Hex) => Promise<Hex>,
  sponsorFees: () => Promise<void>,
) {
  const client = createPublicClient({
    chain: hederaTestnet,
    transport: http("https://testnet.hashio.io/api"),
  });
  if ((await client.getChainId()) !== 296) throw Error("wrong_network");
  const key = JSON.stringify(["fetchdog-registration", 296, author, address.toLowerCase(), name]);
  const saved: Journal = JSON.parse(localStorage.getItem(key) ?? "{}");
  const save = () => localStorage.setItem(key, JSON.stringify(saved));
  let feesChecked = false;
  async function submit(data: Hex) {
    if (!saved.raw) {
      if (!feesChecked && (await client.getBalance({ address })) < authorFeeTarget)
        await sponsorFees();
      feesChecked = true;
      const [nonce, gasPrice, gas] = await Promise.all([
        client.getTransactionCount({ address, blockTag: "pending" }),
        client.getGasPrice(),
        client.estimateGas({ account: address, to: registry, data }),
      ]);
      const tx = {
        type: "legacy",
        chainId: 296,
        nonce,
        gasPrice,
        gas: (gas * 12n) / 10n,
        to: registry,
        data,
        value: 0n,
      } as const;
      const hash = keccak256(serializeTransaction(tx));
      const sig = toHex(toHederaSignature(await sign(hash)));
      for (const yParity of [0, 1] as const) {
        const signature = { r: slice(sig, 0, 32), s: slice(sig, 32, 64), yParity };
        if ((await recoverAddress({ hash, signature })).toLowerCase() === address.toLowerCase()) {
          saved.raw = serializeTransaction(tx, { ...signature, v: 27n + BigInt(yParity) });
          save();
          break;
        }
      }
      if (!saved.raw) throw Error("wrong_wallet");
    }
    const hash = keccak256(saved.raw);
    const known = await client.getTransaction({ hash }).catch((e: Error) => {
      if (e.name === "TransactionNotFoundError") return null;
      throw e;
    });
    if (!known) await client.sendRawTransaction({ serializedTransaction: saved.raw });
    const receipt = await client.waitForTransactionReceipt({ hash, timeout: 90000 });
    if (receipt.status !== "success") {
      delete saved.raw;
      save();
      throw Error("transaction_reverted");
    }
    return receipt;
  }
  if (!saved.id) {
    const receipt = await submit(
      encodeFunctionData({ abi, functionName: "register", args: [authorAgentUri(author, name)] }),
    );
    const events = parseEventLogs({
      abi,
      eventName: "Transfer",
      logs: receipt.logs.filter((l) => l.address.toLowerCase() === registry.toLowerCase()),
    });
    const transfer = events.find(
      (e) => e.args.from === zeroAddress && e.args.to.toLowerCase() === address.toLowerCase(),
    );
    if (!transfer) throw Error("missing_agent");
    saved.id = String(transfer.args.tokenId);
    delete saved.raw;
    save();
  }
  const id = BigInt(saved.id),
    uri = authorAgentUri(author, name, saved.id);
  if (
    (await client.readContract({
      address: registry,
      abi,
      functionName: "tokenURI",
      args: [id],
    })) !== uri
  ) {
    await submit(encodeFunctionData({ abi, functionName: "setAgentURI", args: [id, uri] }));
  }
  delete saved.raw;
  save();
  return saved.id;
}
