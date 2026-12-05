import { authorLabel } from "@fetchdog/shared";
import type { Hex } from "viem";
import { z } from "zod";
import type { Issuer, Registration } from "./issuer";

const input = z.object({
  label: authorLabel,
  signature: z.custom<Hex>((v) => typeof v === "string" && /^0x[0-9a-fA-F]{130}$/.test(v)),
  agentId: z.string().regex(/^[1-9][0-9]{0,76}$/),
});
export const registrationFor = (db: D1Database, id: string) =>
  db.prepare("SELECT * FROM author_registrations WHERE author_id=?").bind(id).first<Registration>();
const status = (row: Registration) => ({ name: row.name, stage: row.stage });
export async function holdName(db: D1Database, issuer: Issuer, id: string, label: unknown) {
  const parsed = authorLabel.safeParse(label);
  if (!parsed.success) return { code: 400 as const, body: { error: "invalid_registration" } };
  const current = await registrationFor(db, id);
  if (current) return { code: 202 as const, body: status(current) };
  const name = parsed.data + ".fetchdog.eth";
  if (!(await issuer.available(name))) return { code: 409 as const, body: { error: "name_taken" } };
  const results = await db.batch([
    db.prepare("DELETE FROM author_name_holds WHERE expires_at<=unixepoch()"),
    db
      .prepare(`INSERT OR IGNORE INTO author_name_holds(author_id,name,expires_at)
      SELECT ?,?,unixepoch()+1800 WHERE NOT EXISTS(SELECT 1 FROM authors WHERE id=? OR seller_ens_name=?)
        AND NOT EXISTS(SELECT 1 FROM author_registrations WHERE author_id=? OR name=?)
      ON CONFLICT(author_id) DO UPDATE SET expires_at=excluded.expires_at,name=excluded.name
        WHERE NOT EXISTS(SELECT 1 FROM author_name_holds WHERE name=excluded.name AND author_id<>excluded.author_id)`)
      .bind(id, name, id, name, id, name),
  ]);
  return results[1]?.meta.changes
    ? { code: 200 as const, body: { stage: "held", name } }
    : { code: 409 as const, body: { error: "name_taken" } };
}
export async function startRegistration(db: D1Database, issuer: Issuer, id: string, body: unknown) {
  const parsed = input.safeParse(body);
  if (!parsed.success) return { code: 400 as const, body: { error: "invalid_registration" } };
  const name = parsed.data.label + ".fetchdog.eth",
    agent = parsed.data.agentId;
  const existing = await registrationFor(db, id);
  if (existing)
    return existing.name === name && existing.agent_id === agent
      ? { code: 202 as const, body: status(existing) }
      : { code: 409 as const, body: { error: "registration_exists" } };
  if (!(await issuer.available(name))) return { code: 409 as const, body: { error: "name_taken" } };
  const identity = await issuer.identity(id, name, agent, parsed.data.signature);
  if (!identity) return { code: 422 as const, body: { error: "identity_mismatch" } };
  await db
    .prepare(
      "INSERT OR IGNORE INTO author_registrations(author_id,name,agent_id,wallet,account_id) SELECT ?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM authors WHERE id=? OR seller_ens_name=?) AND NOT EXISTS(SELECT 1 FROM author_name_holds WHERE name=? AND author_id<>? AND expires_at>unixepoch())",
    )
    .bind(id, name, agent, identity.wallet, identity.accountId, id, name, name, id)
    .run();
  const saved = await registrationFor(db, id);
  return saved?.name === name && saved.agent_id === agent
    ? { code: 202 as const, body: status(saved) }
    : { code: 409 as const, body: { error: "name_taken" } };
}
export async function advanceRegistration(db: D1Database, issuer: Issuer, id: string) {
  const row = await registrationFor(db, id);
  if (!row) return { code: 404 as const, body: { error: "no_registration" } };
  if (row.stage === "verify") {
    if (!(await issuer.verified(row))) return { code: 202 as const, body: status(row) };
    await db.batch([
      db
        .prepare(
          "INSERT INTO authors(id,seller_ens_name,pay_to_account_id) SELECT author_id,name,account_id FROM author_registrations WHERE author_id=? AND stage='verify'",
        )
        .bind(id),
      db.prepare("DELETE FROM author_registrations WHERE author_id=? AND stage='verify'").bind(id),
    ]);
    return { code: 200 as const, body: { stage: "ready", name: row.name } };
  }
  if (!row.raw_tx) {
    if ((row.stage === "resolver" || row.stage === "name") && !(await issuer.available(row.name))) {
      await db
        .prepare(
          "DELETE FROM author_registrations WHERE author_id=? AND stage=? AND name=? AND agent_id=? AND raw_tx IS NULL",
        )
        .bind(id, row.stage, row.name, row.agent_id)
        .run();
      return { code: 409 as const, body: { error: "name_taken" } };
    }
    const tx = await issuer.prepare(row);
    // Store before broadcasting. If another request took the nonce or advanced this row,
    // its signed transaction wins; this candidate never reaches the network.
    await db
      .prepare(
        "UPDATE OR IGNORE author_registrations SET paused=0,raw_tx=?,nonce=?,signer=? WHERE author_id=? AND stage=? AND name=? AND agent_id=? AND raw_tx IS NULL",
      )
      .bind(tx.raw, tx.nonce, tx.signer, id, row.stage, row.name, row.agent_id)
      .run();
  } else {
    const receipt = await issuer.settle(row);
    if (receipt.status !== "pending") {
      const next = { resolver: "name", name: "records", records: "verify" }[row.stage];
      await db
        .prepare(
          "UPDATE author_registrations SET paused=?,stage=?,resolver=COALESCE(?,resolver),raw_tx=NULL,nonce=NULL,signer=NULL WHERE author_id=? AND stage=? AND raw_tx=?",
        )
        .bind(
          receipt.status === "ok" ? 0 : 1,
          receipt.status === "ok" ? next : row.stage,
          receipt.resolver ?? null,
          id,
          row.stage,
          row.raw_tx,
        )
        .run();
      if (receipt.status === "reverted")
        return { code: 503 as const, body: { error: "transaction_reverted" } };
    }
  }
  return { code: 202 as const, body: status(row) };
}
