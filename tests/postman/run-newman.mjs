// Runs the Postman collection against a local `wrangler dev` (no live network, no payment keys).
// 1) apply the D1 migrations locally  2) start the Worker  3) run Newman  4) always stop the Worker

import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import newman from "newman";
import { startStubServer } from "./stub-server.mjs";

const PORT = Number(process.env.NEWMAN_PORT ?? 8799);
const ORIGIN = "https://fetchdog.example";
const root = fileURLToPath(new URL("../..", import.meta.url));
const collection = fileURLToPath(new URL("./articles.postman_collection.json", import.meta.url));
const environment = fileURLToPath(new URL("./local.postman_environment.json", import.meta.url));

const wrangler = (args, options = {}) => [
  "pnpm",
  ["--filter", "@fetchdog/api", "exec", "wrangler", ...args],
  { cwd: root, ...options },
];

// Migrations and the two demo articles (version 1, with an HCS reference), local D1 and R2 only.
const seed = spawnSync("node", ["scripts/seed-fixture.ts"], { cwd: root, encoding: "utf8" });
if (seed.status !== 0) {
  console.error(seed.stdout, seed.stderr);
  process.exit(1);
}

const stub = await startStubServer();

// A throwaway Privy-like login: an ES256 key pair, its public key as the Worker's verification key,
// and two author tokens signed with the private key. Nothing here is a real key.
const b64url = (input) => Buffer.from(input).toString("base64url");
const { publicKey, privateKey } = await crypto.subtle.generateKey(
  { name: "ECDSA", namedCurve: "P-256" },
  true,
  ["sign", "verify"],
);
const publicPem = `-----BEGIN PUBLIC KEY-----\n${Buffer.from(await crypto.subtle.exportKey("spki", publicKey)).toString("base64")}\n-----END PUBLIC KEY-----`;
const PRIVY_APP = "newman-app";
async function mintToken(sub) {
  const header = b64url(JSON.stringify({ alg: "ES256", typ: "JWT" }));
  const payload = b64url(
    JSON.stringify({
      iss: "privy.io",
      aud: PRIVY_APP,
      sub,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 3600,
    }),
  );
  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    privateKey,
    Buffer.from(`${header}.${payload}`),
  );
  return `${header}.${payload}.${b64url(Buffer.from(signature))}`;
}
const authorA = await mintToken("did:privy:newman-a");
const authorB = await mintToken("did:privy:newman-b");

// Two registered authors for the collection (local D1 only).
const addAuthors = spawnSync(
  ...wrangler([
    "d1",
    "execute",
    "fetchdog",
    "--local",
    "--command",
    "INSERT OR REPLACE INTO authors (id, seller_ens_name, pay_to_account_id, usdc_associated) VALUES ('did:privy:newman-a', 'newman-a.fixture-fetchdog.eth', '0.0.1001', 1), ('did:privy:newman-b', 'newman-b.fixture-fetchdog.eth', '0.0.1003', 1);",
  ]),
  { encoding: "utf8" },
);
if (addAuthors.status !== 0) {
  console.error(addAuthors.stdout, addAuthors.stderr);
  process.exit(1);
}

const server = spawn(
  ...wrangler(
    [
      "dev",
      "--local",
      "--ip",
      "127.0.0.1",
      "--port",
      String(PORT),
      "--var",
      `ALLOWED_ORIGINS:${ORIGIN}`,
      "--var",
      `FACILITATOR_URL:${stub.origin}/facilitator`,
      "--var",
      "PAYMENT_ASSET:0.0.429274",
      "--var",
      "HCS_TOPIC_ID:0.0.1002",
      "--var",
      `PRIVY_APP_ID:${PRIVY_APP}`,
      "--var",
      `PRIVY_VERIFICATION_KEY:${publicPem.replaceAll("\n", "\\n")}`,
      "--var",
      `HEDERA_MIRROR_NODE_URL:${stub.origin}/mirror`,
    ],
    { detached: true, stdio: ["ignore", "pipe", "pipe"] },
  ),
);
let serverLog = "";
server.stdout.on("data", (chunk) => {
  serverLog += chunk;
});
server.stderr.on("data", (chunk) => {
  serverLog += chunk;
});
const stop = () => {
  try {
    process.kill(-server.pid, "SIGTERM");
  } catch {
    // already stopped
  }
};
process.on("SIGINT", () => {
  stop();
  process.exit(130);
});

async function waitUntilUp() {
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    try {
      if ((await fetch(`http://127.0.0.1:${PORT}/health`)).ok) return;
    } catch {
      // not listening yet
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error("wrangler dev did not become ready in 90 seconds");
}

let failed = true;
try {
  await waitUntilUp();
  const summary = await new Promise((resolve, reject) => {
    newman.run(
      {
        collection,
        environment,
        envVar: [
          { key: "baseUrl", value: `http://127.0.0.1:${PORT}` },
          { key: "stubUrl", value: stub.origin },
          { key: "authorA", value: authorA },
          { key: "authorB", value: authorB },
        ],
        reporters: "cli",
      },
      (error, result) => (error ? reject(error) : resolve(result)),
    );
  });
  failed = summary.run.failures.length > 0;
  if (failed || process.env.NEWMAN_DEBUG)
    console.error(serverLog.split("\n").slice(-60).join("\n"));
} catch (error) {
  console.error(String(error));
  console.error(serverLog.split("\n").slice(-30).join("\n"));
} finally {
  stop();
  await stub.close();
}
process.exit(failed ? 1 : 0);
