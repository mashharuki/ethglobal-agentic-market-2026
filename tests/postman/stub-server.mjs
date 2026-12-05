// Local stand-ins for the two outside services the API talks to, so Newman can run the whole
// purchase flow without a live network or a payment key (constitution IV, research R-16):
//   /facilitator/*  the stub x402 facilitator (tests/integration/stub-facilitator.ts)
//   /mirror/*       the one Mirror Node read the purchase needs: an account's public key
//   /control/*      lets a collection step switch the facilitator mode, read its counters, and
//                   register an HCS message that the Mirror stub then serves

import { createServer } from "node:http";
import { createStubFacilitator } from "../integration/stub-facilitator.ts";

const FACILITATOR_ORIGIN = "http://facilitator.stub";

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
            key: { _type: "ECDSA_SECP256K1", key: `02${"ab".repeat(32)}` },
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
          }),
        );
      }
      if (request.method === "POST" && url.pathname === "/control/hcs") {
        const { sequence, message } = JSON.parse((await readBody(request)).toString("utf8"));
        hcsMessages.set(Number(sequence), {
          message,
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
