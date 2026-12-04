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
