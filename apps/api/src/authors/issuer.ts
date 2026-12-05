import {
  accountIdForEvmAddress,
  authorAgentUri,
  createEnsReader,
  createMirrorClient,
  HEDERA_TESTNET_ERC8004_REGISTRY as identityRegistry,
  readAgent,
  registrationConsent,
  resolveSeller,
  sellerEndpoint,
} from "@fetchdog/shared";
import {
  type Address,
  createPublicClient,
  createWalletClient,
  encodeFunctionData,
  type Hex,
  http,
  keccak256,
  parseEventLogs,
  recoverMessageAddress,
  toHex,
  zeroAddress,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import {
  DELEGATED_KEYS,
  eacSetters,
  ENSV2_SEPOLIA as ens,
  ethRegistryAbi,
  verifiableFactoryAbi as factoryAbi,
  ROLES_ALL,
  permissionedResolverAbi as resolverAbi,
  sellerRecordCalls,
  userRegistryAbi,
} from "../../../../scripts/lib/ensv2.ts";

export interface Registration {
  author_id: string;
  name: string;
  agent_id: string;
  wallet: Address;
  account_id: string;
  stage: "resolver" | "name" | "records" | "verify";
  resolver: Address | null;
  raw_tx: Hex | null;
}
interface Prepared {
  raw: Hex;
  nonce: number;
  signer: Address;
}
export interface Issuer {
  available(name: string): Promise<boolean>;
  identity(
    author: string,
    name: string,
    id: string,
    signature: Hex,
  ): Promise<{ wallet: Address; accountId: string } | null>;
  prepare(row: Registration): Promise<Prepared>;
  settle(row: Registration): Promise<{ status: "pending" | "reverted" | "ok"; resolver?: Address }>;
  verified(row: Registration): Promise<boolean>;
}
type Settings = {
  REGISTRAR_SEPOLIA_KEY?: Hex;
  SEPOLIA_RPC_URL?: string;
  HEDERA_MIRROR_NODE_URL?: string;
  PAYMENT_ASSET?: string;
};
export function configuredIssuer(settings: Settings): Issuer | null {
  if (
    !settings.REGISTRAR_SEPOLIA_KEY ||
    !settings.SEPOLIA_RPC_URL ||
    !settings.HEDERA_MIRROR_NODE_URL ||
    !settings.PAYMENT_ASSET
  )
    return null;
  const account = privateKeyToAccount(settings.REGISTRAR_SEPOLIA_KEY);
  const transport = http(settings.SEPOLIA_RPC_URL);
  const client = createPublicClient({ chain: sepolia, transport });
  const wallet = createWalletClient({ account, chain: sepolia, transport });
  const mirror = createMirrorClient(settings.HEDERA_MIRROR_NODE_URL);
  const match = /^0\.0\.(\d+)$/.exec(settings.PAYMENT_ASSET);
  if (!match?.[1]) return null;
  const asset = toHex(BigInt(match[1]), { size: 20 });
  const parent = "fetchdog";
  const registry = async () =>
    client.readContract({
      address: ens.ethRegistry,
      abi: ethRegistryAbi,
      functionName: "getSubregistry",
      args: [parent],
    });
  async function transaction(row: Registration): Promise<{ to: Address; data: Hex }> {
    if (row.stage === "resolver") {
      return {
        to: ens.verifiableFactory,
        data: encodeFunctionData({
          abi: factoryAbi,
          functionName: "deployProxy",
          args: [
            ens.permissionedResolverImpl,
            BigInt(keccak256(toHex(JSON.stringify([row.name, row.author_id, row.agent_id])))),
            encodeFunctionData({
              abi: resolverAbi,
              functionName: "initialize",
              args: [[{ account: account.address, roleBitmap: ROLES_ALL }], []],
            }),
          ],
        }),
      };
    }
    if (!row.resolver) throw Error("Missing resolver");
    if (row.stage === "name") {
      const expiry = await client.readContract({
        address: ens.ethRegistry,
        abi: ethRegistryAbi,
        functionName: "getExpiry",
        args: [BigInt(keccak256(toHex(parent)))],
      });
      return {
        to: await registry(),
        data: encodeFunctionData({
          abi: userRegistryAbi,
          functionName: "register",
          args: [
            row.name.slice(0, row.name.indexOf(".")),
            account.address,
            zeroAddress,
            row.resolver,
            ROLES_ALL,
            expiry,
          ],
        }),
      };
    }
    const calls = sellerRecordCalls({
      name: row.name,
      payTo: row.wallet,
      usdcEvmAddress: asset,
      registry: identityRegistry.address,
      agentId: row.agent_id,
      endpoint: sellerEndpoint,
    });
    for (const setter of eacSetters(row.name, DELEGATED_KEYS))
      calls.push(
        encodeFunctionData({
          abi: resolverAbi,
          functionName: "grantSetterRoles",
          args: [setter, row.wallet],
        }),
      );
    return {
      to: row.resolver,
      data: encodeFunctionData({ abi: resolverAbi, functionName: "multicall", args: [calls] }),
    };
  }
  return {
    async available(name) {
      const address = await registry();
      const [status, authorized, balance] = await Promise.all([
        client.readContract({
          address,
          abi: userRegistryAbi,
          functionName: "getStatus",
          args: [BigInt(keccak256(toHex(name.slice(0, name.indexOf(".")))))],
        }),
        client.readContract({
          address,
          abi: userRegistryAbi,
          functionName: "hasRootRoles",
          args: [1n, account.address],
        }),
        client.getBalance({ address: account.address }),
      ]);
      if (!authorized || balance === 0n) throw Error("Registrar unavailable");
      return status === 0;
    },
    async identity(author, name, id, signature) {
      const signed = await recoverMessageAddress({
        message: registrationConsent(author, name, id),
        signature,
      }).catch(() => null);
      if (!signed) return null;
      const agent = await readAgent(mirror, identityRegistry, BigInt(id));
      if (agent.tokenUri !== authorAgentUri(author, name, id)) return null;
      const [accountId, ownerId, signedId] = await Promise.all([
        accountIdForEvmAddress(mirror, agent.agentWallet),
        accountIdForEvmAddress(mirror, agent.owner),
        accountIdForEvmAddress(mirror, signed),
      ]);
      return accountId && ownerId === accountId && signedId === accountId
        ? { wallet: signed, accountId }
        : null;
    },
    async prepare(row) {
      if ((await client.getChainId()) !== sepolia.id) throw Error("Unexpected network");
      const request = await wallet.prepareTransactionRequest({
        ...(await transaction(row)),
        type: "eip1559",
      });
      return {
        raw: await wallet.signTransaction(request),
        nonce: request.nonce,
        signer: account.address,
      };
    },
    async settle(row) {
      const raw = row.raw_tx;
      if (!raw) throw Error("Missing signed transaction");
      const hash = keccak256(raw);
      const receipt = await client.getTransactionReceipt({ hash }).catch((error: Error) => {
        if (error.name === "TransactionReceiptNotFoundError") return null;
        throw error;
      });
      if (!receipt) {
        const known = await client.getTransaction({ hash }).catch((error: Error) => {
          if (error.name === "TransactionNotFoundError") return null;
          throw error;
        });
        if (!known) await client.sendRawTransaction({ serializedTransaction: raw });
        return { status: "pending" };
      }
      if (receipt.status !== "success") return { status: "reverted" };
      if (row.stage !== "resolver") return { status: "ok" };
      const events = parseEventLogs({
        abi: factoryAbi,
        eventName: "ProxyDeployed",
        logs: receipt.logs.filter((l) => l.address.toLowerCase() === ens.verifiableFactory),
      });
      const resolver = events.find(
        (e) => e.args.sender.toLowerCase() === account.address.toLowerCase(),
      )?.args.proxyAddress;
      if (!resolver) throw Error("Resolver deployment not confirmed");
      return { status: "ok", resolver };
    },
    async verified(row) {
      const result = await resolveSeller(
        { ens: createEnsReader(client), mirror, paymentChainId: 296 },
        row.name,
      );
      if (result.kind !== "resolved") return false;
      const r = result.resolution;
      return (
        r.identity.agentId === row.agent_id &&
        r.identity.ensToRegistry &&
        r.identity.registryToEns &&
        r.identity.walletMatchesPayTo &&
        r.payTo.hederaAccountId === row.account_id &&
        r.paymentPreference.asset.toLowerCase() === asset.toLowerCase() &&
        r.mcpEndpoint === sellerEndpoint
      );
    },
  };
}
