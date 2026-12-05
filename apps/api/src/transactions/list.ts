import { createMirrorClient, getTokenTransfers } from "@fetchdog/shared";
import { Hono } from "hono";
import type { AppConfig } from "../config";
import { listPublicTransactions } from "../storage/d1";

// The public list of product transactions for the live demo (FR-023). Each entry says when, which
// article version, and which transaction to open on HashScan: nothing about the body, the buyer,
// a key or a signature (FR-025). The time is the transaction's consensus time from the Mirror Node;
// if the Mirror Node does not answer, the time the purchase was recorded stands in.

type Env = { Bindings: CloudflareBindings; Variables: { config: AppConfig; requestId: string } };

const LIMIT = 50;

/** `2026-12-05T01:35:45.123Z` -> `1796434545.123000000` (seconds.nanoseconds). */
function toConsensusFormat(iso: string): string {
  const ms = Date.parse(iso);
  const seconds = Math.floor(ms / 1000);
  const nanos = (ms % 1000) * 1_000_000;
  return `${seconds}.${String(nanos).padStart(9, "0")}`;
}

export function transactionRoutes() {
  const routes = new Hono<Env>();
  routes.get("/", async (c) => {
    const rows = await listPublicTransactions(c.env.DB, LIMIT);
    const payment = c.var.config.payment;
    const mirror = payment === null ? null : createMirrorClient(payment.mirrorUrl);
    const list = await Promise.all(
      rows.map(async (row) => {
        let consensusTimestamp = toConsensusFormat(row.createdAt);
        if (mirror !== null && payment !== null) {
          try {
            const found = await getTokenTransfers(mirror, row.transactionId, payment.asset);
            if (found !== null) consensusTimestamp = found.consensusTimestamp;
          } catch {
            // keep the recorded time
          }
        }
        return {
          articleId: row.articleId,
          version: row.version,
          title: row.title,
          sellerEnsName: row.sellerEnsName,
          priceAtomic: row.priceAtomic,
          transactionId: row.transactionId,
          consensusTimestamp,
        };
      }),
    );
    return c.json(list);
  });
  return routes;
}
