// Local stand-ins for the two outside services the API talks to, so Newman can run the whole
// purchase flow without a live network or a payment key (constitution IV, research R-16):
//   /facilitator/*  the stub x402 facilitator (tests/integration/stub-facilitator.ts)
//   /mirror/*       the one Mirror Node read the purchase needs: an account's public key
//   /control/*      lets a collection step switch the facilitator mode, read its counters, and
//                   register an HCS message that the Mirror stub then serves, and sign a message with
//                   a throwaway test key (Postman cannot do secp256k1)

import { createServer } from "node:http";
import { keccak256, toBytes } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { createStubFacilitator } from "../integration/stub-facilitator.ts";

const FACILITATOR_ORIGIN = "http://facilitator.stub";

// Throwaway test keys (they belong to no account). The Mirror stub reports BUYER_PUBLIC_KEY as every
// account's key, so a signature from the "buyer" key is the right one and one from "other" is not.
// Hedera ECDSA signatures are over keccak256(message), 64 bytes r||s.
const KEYS = {
  buyer: "0x2b8c5f3e1d4a6970b3c2e1f0a9d8c7b6a5948372615049382716059483726150",
  other: "0x4c0883a69102937d6231471b5dbb6204fe5129617082792ae468d01a3f362318",
};
const BUYER_PUBLIC_KEY = "02e77833368fe2e051d67b1f84db22400771cf6501d923f0303ce5e44c8ea1cc79";
const signMessage = async (key, message) =>
  (await privateKeyToAccount(KEYS[key]).sign({ hash: keccak256(toBytes(message)) })).slice(2, 130);

const readBody = async (request) => {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return Buffer.concat(chunks);
};

const send = (response, status, body, headers = { "content-type": "application/json" }) => {
  response.writeHead(status, headers);
  response.end(body);
};

export async function startStubServer() {
  const facilitator = createStubFacilitator(FACILITATOR_ORIGIN);
  /** HCS messages the collection registers: sequence -> { message, consensusTimestamp }. */
  const hcsMessages = new Map();
  const server = createServer(async (request, response) => {
    try {
      const url = new URL(request.url ?? "/", "http://127.0.0.1");
      if (url.pathname.startsWith("/facilitator/")) {
        const body = await readBody(request);
        const forwarded = await facilitator.fetch(
          `${FACILITATOR_ORIGIN}${url.pathname.slice("/facilitator".length)}`,
          {
            method: request.method,
            headers: { "content-type": "application/json" },
            body: request.method === "GET" || body.length === 0 ? undefined : body,
          },
        );
        return send(response, forwarded.status, await forwarded.text());
      }
      const account = /^\/mirror\/api\/v1\/accounts\/(\d+\.\d+\.\d+)$/.exec(url.pathname);
      if (account) {
        return send(
          response,
          200,
          JSON.stringify({
            account: account[1],
            key: { _type: "ECDSA_SECP256K1", key: BUYER_PUBLIC_KEY },
          }),
        );
      }
      const hcs = /^\/mirror\/api\/v1\/topics\/([\d.]+)\/messages\/(\d+)$/.exec(url.pathname);
      if (hcs) {
        const found = hcsMessages.get(Number(hcs[2]));
        if (!found) return send(response, 404, JSON.stringify({ error: "not_found" }));
        return send(
          response,
          200,
          JSON.stringify({
            message: Buffer.from(found.message, "utf8").toString("base64"),
            consensus_timestamp: found.consensusTimestamp,
            sequence_number: Number(hcs[2]),
            topic_id: hcs[1],
            payer_account_id: found.payer,
          }),
        );
      }
      if (request.method === "POST" && url.pathname === "/control/sign") {
        const { key, message } = JSON.parse((await readBody(request)).toString("utf8"));
        if (!(key in KEYS) || typeof message !== "string") {
          return send(response, 400, JSON.stringify({ error: "bad_request" }));
        }
        return send(
          response,
          200,
          JSON.stringify({
            signature: await signMessage(key, message),
            publicKey: BUYER_PUBLIC_KEY,
          }),
        );
      }
      if (request.method === "POST" && url.pathname === "/control/hcs") {
        const { sequence, message, payer } = JSON.parse((await readBody(request)).toString("utf8"));
        hcsMessages.set(Number(sequence), {
          message,
          // The account that sent the record; the API accepts only the author's own (newman-a).
          payer: payer ?? "0.0.1001",
          consensusTimestamp: `1796400000.${String(sequence).padStart(9, "0")}`,
        });
        return send(response, 200, JSON.stringify({ sequence }));
      }
      if (request.method === "POST" && url.pathname === "/control/mode") {
        const { mode } = JSON.parse((await readBody(request)).toString("utf8"));
        if (!["ok", "verify_invalid", "settle_fail", "down"].includes(mode)) {
          return send(response, 400, JSON.stringify({ error: "unknown_mode" }));
        }
        facilitator.mode = mode;
        return send(response, 200, JSON.stringify({ mode }));
      }
      if (request.method === "GET" && url.pathname === "/control/state") {
        return send(
          response,
          200,
          JSON.stringify({ mode: facilitator.mode, settlements: facilitator.settlements.length }),
        );
      }
      return send(response, 404, JSON.stringify({ error: "not_found" }));
    } catch (error) {
      return send(response, 500, JSON.stringify({ error: String(error) }));
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  return {
    origin: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}
