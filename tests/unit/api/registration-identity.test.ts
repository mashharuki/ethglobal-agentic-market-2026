import { decodeFunctionData, encodeAbiParameters, parseAbi } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { afterEach, expect, it, vi } from "vitest";
import { configuredIssuer } from "../../../apps/api/src/authors/issuer";
import { authorAgentUri, registrationConsent } from "../../../packages/shared/src/index";

afterEach(() => vi.unstubAllGlobals());
it("binds a real wallet signature to the Privy login, chosen ENS name, and ERC-8004 identity", async () => {
  const owner = privateKeyToAccount(generatePrivateKey());
  const other = privateKeyToAccount(generatePrivateKey());
  const author = "did:privy:alice",
    name = "writer.fetchdog.eth",
    id = "81";
  const abi = parseAbi([
    "function ownerOf(uint256) view returns(address)",
    "function getAgentWallet(uint256) view returns(address)",
    "function tokenURI(uint256) view returns(string)",
  ]);
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (url.endsWith("/contracts/call")) {
      const { functionName } = decodeFunctionData({
        abi,
        data: JSON.parse(String(init?.body)).data,
      });
      return Response.json({
        result:
          functionName === "tokenURI"
            ? encodeAbiParameters([{ type: "string" }], [authorAgentUri(author, name, id)])
            : encodeAbiParameters([{ type: "address" }], [owner.address]),
      });
    }
    if (url.endsWith(owner.address.toLowerCase())) return Response.json({ account: "0.0.700" });
    return new Response(null, { status: 404 });
  });
  const service = configuredIssuer({
    REGISTRAR_SEPOLIA_KEY: generatePrivateKey(),
    SEPOLIA_RPC_URL: "https://rpc.test",
    HEDERA_MIRROR_NODE_URL: "https://mirror.test",
    PAYMENT_ASSET: "0.0.429274",
  });
  if (!service) throw Error("issuer unavailable");
  const msg = { message: registrationConsent(author, name, id) };
  const signed = await owner.signMessage(msg);
  expect(await service.identity(author, name, id, signed)).toEqual({
    wallet: owner.address,
    accountId: "0.0.700",
  });
  expect(await service.identity(author, name, id, await other.signMessage(msg))).toBeNull();
  expect(await service.identity(author, "else.fetchdog.eth", id, signed)).toBeNull();
  expect(await service.identity("did:privy:other", name, id, signed)).toBeNull();
});
