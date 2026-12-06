// D1 access for the API. Every statement is parameterized (constitution: never concatenate SQL).
// Multi-step changes use db.batch so they commit or fail together.

export type OrderState = "quoted" | "verified" | "settling" | "settled" | "failed";
type VersionState = "stored" | "hcs_pending" | "sellable";

export interface VersionRow {
  articleId: string;
  version: number;
  title: string;
  previewJson: string;
  priceAtomic: string;
  bodySha256: string;
  bodyR2Key: string;
  hcsTopicId: string | null;
  hcsSequence: number | null;
  hcsConsensusTimestamp: string | null;
  hcsSubmitTxId: string | null;
  state: VersionState;
}

export interface OrderRow {
  id: string;
  buyerAccountId: string;
  articleId: string;
  version: number;
  bodySha256: string;
  priceAtomic: string;
  asset: string;
  network: string;
  payTo: string;
  state: OrderState;
  recoveryJson: string | null;
  transactionId: string | null;
  createdAt: string;
}

type Row = Record<string, unknown>;

const toVersion = (r: Row): VersionRow => ({
  articleId: r.article_id as string,
  version: r.version as number,
  title: r.title as string,
  previewJson: r.preview_json as string,
  priceAtomic: r.price_atomic as string,
  bodySha256: r.body_sha256 as string,
  bodyR2Key: r.body_r2_key as string,
  hcsTopicId: (r.hcs_topic_id as string | null) ?? null,
  hcsSequence: (r.hcs_sequence as number | null) ?? null,
  hcsConsensusTimestamp: (r.hcs_consensus_timestamp as string | null) ?? null,
  hcsSubmitTxId: (r.hcs_submit_tx_id as string | null) ?? null,
  state: r.state as VersionState,
});

const toOrder = (r: Row): OrderRow => ({
  id: r.id as string,
  buyerAccountId: r.buyer_account_id as string,
  articleId: r.article_id as string,
  version: r.version as number,
  bodySha256: r.body_sha256 as string,
  priceAtomic: r.price_atomic as string,
  asset: r.asset as string,
  network: r.network as string,
  payTo: r.pay_to as string,
  state: r.state as OrderState,
  recoveryJson: (r.recovery_json as string | null) ?? null,
  transactionId: (r.transaction_id as string | null) ?? null,
  createdAt: r.created_at as string,
});

export async function getVersion(
  db: D1Database,
  articleId: string,
  version: number,
): Promise<VersionRow | null> {
  const row = await db
    .prepare("SELECT * FROM article_versions WHERE article_id = ?1 AND version = ?2")
    .bind(articleId, version)
    .first<Row>();
  return row ? toVersion(row) : null;
}

/** Inserts a new immutable version in the `stored` state. Fails if (article, version) exists. */
export async function insertVersion(
  db: D1Database,
  v: Pick<
    VersionRow,
    "articleId" | "version" | "title" | "previewJson" | "priceAtomic" | "bodySha256" | "bodyR2Key"
  >,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO article_versions
         (article_id, version, title, preview_json, price_atomic, body_sha256, body_r2_key)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`,
    )
    .bind(v.articleId, v.version, v.title, v.previewJson, v.priceAtomic, v.bodySha256, v.bodyR2Key)
    .run();
}

/** Records the HCS submit transaction id so a stopped publish resumes instead of resubmitting. */
export async function markHcsPending(
  db: D1Database,
  articleId: string,
  version: number,
  submitTxId: string,
): Promise<void> {
  await db
    .prepare(
      `UPDATE article_versions SET state = 'hcs_pending', hcs_submit_tx_id = ?3
       WHERE article_id = ?1 AND version = ?2 AND state IN ('stored', 'hcs_pending')`,
    )
    .bind(articleId, version, submitTxId)
    .run();
}

/** Makes a version sellable once its HCS record is confirmed. Returns false if not applicable. */
export async function markSellable(
  db: D1Database,
  articleId: string,
  version: number,
  hcs: { topicId: string; sequence: number; consensusTimestamp: string },
): Promise<boolean> {
  const result = await db
    .prepare(
      `UPDATE article_versions
         SET state = 'sellable', hcs_topic_id = ?3, hcs_sequence = ?4, hcs_consensus_timestamp = ?5
       WHERE article_id = ?1 AND version = ?2 AND state IN ('stored', 'hcs_pending')`,
    )
    .bind(articleId, version, hcs.topicId, hcs.sequence, hcs.consensusTimestamp)
    .run();
  return (result.meta.changes ?? 0) === 1;
}

export type NewOrder = Pick<
  OrderRow,
  | "id"
  | "buyerAccountId"
  | "articleId"
  | "version"
  | "bodySha256"
  | "priceAtomic"
  | "asset"
  | "network"
  | "payTo"
  | "createdAt"
>;

/**
 * Creates a `quoted` order. Returns null when the buyer already has an in-flight order for this
 * version (the partial unique index): concurrent purchases settle once.
 */
export async function createOrder(db: D1Database, o: NewOrder): Promise<OrderRow | null> {
  try {
    await db
      .prepare(
        `INSERT INTO orders
           (id, buyer_account_id, article_id, version, body_sha256, price_atomic, asset, network, pay_to, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)`,
      )
      .bind(
        o.id,
        o.buyerAccountId,
        o.articleId,
        o.version,
        o.bodySha256,
        o.priceAtomic,
        o.asset,
        o.network,
        o.payTo,
        o.createdAt,
      )
      .run();
  } catch (error) {
    if (error instanceof Error && /UNIQUE constraint failed/.test(error.message)) return null;
    throw error;
  }
  return getOrder(db, o.id);
}

export async function getOrder(db: D1Database, id: string): Promise<OrderRow | null> {
  const row = await db.prepare("SELECT * FROM orders WHERE id = ?1").bind(id).first<Row>();
  return row ? toOrder(row) : null;
}

const NEXT_STATE: Record<OrderState, OrderState[]> = {
  quoted: ["verified", "failed"],
  verified: ["settling", "failed"],
  settling: ["settled", "failed"],
  settled: [],
  failed: [],
};

/** Moves an order forward only along the allowed path. Returns false if the move is not allowed. */
export async function advanceOrder(
  db: D1Database,
  id: string,
  from: OrderState,
  to: OrderState,
  recoveryJson?: string,
): Promise<boolean> {
  if (!NEXT_STATE[from].includes(to)) return false;
  const result = await db
    .prepare(
      `UPDATE orders SET state = ?3, recovery_json = COALESCE(?4, recovery_json)
       WHERE id = ?1 AND state = ?2`,
    )
    .bind(id, from, to, recoveryJson ?? null)
    .run();
  return (result.meta.changes ?? 0) === 1;
}

/**
 * Settles an order and creates the entitlement in one batch: both happen or neither does.
 * Returns false when the order is not `settling` (or the transaction id is already used).
 */
export async function settleOrder(
  db: D1Database,
  order: Pick<OrderRow, "id" | "buyerAccountId" | "articleId" | "version">,
  transactionId: string,
  buyerPublicKey: string,
  now: string,
): Promise<boolean> {
  try {
    const [update] = await db.batch([
      db
        .prepare(
          `UPDATE orders SET state = 'settled', transaction_id = ?2
           WHERE id = ?1 AND state = 'settling'`,
        )
        .bind(order.id, transactionId),
      db
        .prepare(
          `INSERT INTO entitlements
             (buyer_account_id, article_id, version, transaction_id, buyer_public_key, created_at)
           SELECT buyer_account_id, article_id, version, ?2, ?3, ?4
           FROM orders WHERE id = ?1 AND state = 'settled' AND transaction_id = ?2`,
        )
        .bind(order.id, transactionId, buyerPublicKey, now),
    ]);
    return (update?.meta.changes ?? 0) === 1;
  } catch (error) {
    if (error instanceof Error && /UNIQUE constraint failed/.test(error.message)) return false;
    throw error;
  }
}

export async function hasEntitlement(
  db: D1Database,
  buyerAccountId: string,
  articleId: string,
  version: number,
): Promise<boolean> {
  const row = await db
    .prepare(
      `SELECT 1 AS found FROM entitlements
       WHERE buyer_account_id = ?1 AND article_id = ?2 AND version = ?3`,
    )
    .bind(buyerAccountId, articleId, version)
    .first<Row>();
  return row !== null;
}

export async function issueChallenge(
  db: D1Database,
  c: { nonce: string; articleId: string; version: number; origin: string; expiresAt: string },
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO redeem_challenges (nonce, article_id, version, origin, expires_at)
       VALUES (?1, ?2, ?3, ?4, ?5)`,
    )
    .bind(c.nonce, c.articleId, c.version, c.origin, c.expiresAt)
    .run();
}

export type ChallengeResult = "consumed" | "unknown" | "expired" | "reused";

/** Consumes a nonce exactly once. The atomic UPDATE is what stops a replay. */
export async function consumeChallenge(
  db: D1Database,
  nonce: string,
  now: string,
): Promise<ChallengeResult> {
  const result = await db
    .prepare(
      `UPDATE redeem_challenges SET consumed_at = ?2
       WHERE nonce = ?1 AND consumed_at IS NULL AND expires_at > ?2`,
    )
    .bind(nonce, now)
    .run();
  if ((result.meta.changes ?? 0) === 1) return "consumed";
  const row = await db
    .prepare("SELECT consumed_at, expires_at FROM redeem_challenges WHERE nonce = ?1")
    .bind(nonce)
    .first<{ consumed_at: string | null; expires_at: string }>();
  if (!row) return "unknown";
  return row.consumed_at !== null ? "reused" : "expired";
}

export interface SellerRow {
  authorId: string;
  sellerEnsName: string;
  payToAccountId: string;
  articleStatus: "draft" | "published" | "unlisted";
}

/** The author behind an article: who gets paid, and under which name. */
export async function getSeller(db: D1Database, articleId: string): Promise<SellerRow | null> {
  const row = await db
    .prepare(
      `SELECT a.id AS author_id, a.seller_ens_name, a.pay_to_account_id, r.status
       FROM articles r JOIN authors a ON a.id = r.author_id WHERE r.id = ?1`,
    )
    .bind(articleId)
    .first<Row>();
  return row
    ? {
        authorId: row.author_id as string,
        sellerEnsName: row.seller_ens_name as string,
        payToAccountId: row.pay_to_account_id as string,
        articleStatus: row.status as SellerRow["articleStatus"],
      }
    : null;
}

export interface SellableRow {
  version: VersionRow;
  sellerEnsName: string;
}

/**
 * Newest sellable version of every published article, optionally filtered by a search text that
 * is matched against the title and the public verification conditions only (never the body).
 */
export async function listSellable(
  db: D1Database,
  query: string | null,
  includeExcerpts: boolean,
): Promise<SellableRow[]> {
  const needle = query === null ? null : `%${query.replace(/[\\%_]/g, "\\$&")}%`;
  const rows = await db
    .prepare(
      `SELECT v.*, a.seller_ens_name FROM article_versions v
         JOIN articles r ON r.id = v.article_id
         JOIN authors a ON a.id = r.author_id
       WHERE v.state = 'sellable' AND r.status = 'published'
         AND v.version = (SELECT MAX(v2.version) FROM article_versions v2
                          WHERE v2.article_id = v.article_id AND v2.state = 'sellable'
                            AND (?2 = 1 OR CASE WHEN json_valid(v2.preview_json)
                                 THEN json_type(v2.preview_json, '$.sdk') END = 'text'))
         AND (?1 IS NULL OR v.title LIKE ?1 ESCAPE '\\' OR v.preview_json LIKE ?1 ESCAPE '\\')
       ORDER BY v.article_id`,
    )
    .bind(needle, Number(includeExcerpts))
    .all<Row>();
  return rows.results.map((r) => ({
    version: toVersion(r),
    sellerEnsName: r.seller_ens_name as string,
  }));
}

/**
 * Frees the buyer's in-flight slot for orders that were quoted or verified but never paid.
 * Orders already `settling` are never expired: money may have moved.
 */
export async function expireStaleOrders(
  db: D1Database,
  buyerAccountId: string,
  articleId: string,
  version: number,
  olderThan: string,
): Promise<void> {
  await db
    .prepare(
      `UPDATE orders SET state = 'failed'
       WHERE buyer_account_id = ?1 AND article_id = ?2 AND version = ?3
         AND state IN ('quoted', 'verified') AND created_at < ?4`,
    )
    .bind(buyerAccountId, articleId, version, olderThan)
    .run();
}

/**
 * The buyer's open quote for a version: an order that was quoted and not yet paid. Asking for a
 * quote again returns this order instead of creating a second one.
 */
export async function getOpenQuote(
  db: D1Database,
  buyerAccountId: string,
  articleId: string,
  version: number,
): Promise<OrderRow | null> {
  const row = await db
    .prepare(
      `SELECT * FROM orders
       WHERE buyer_account_id = ?1 AND article_id = ?2 AND version = ?3 AND state = 'quoted'`,
    )
    .bind(buyerAccountId, articleId, version)
    .first<Row>();
  return row ? toOrder(row) : null;
}

export interface PublicTransactionRow {
  priceAtomic: string;
  sellerEnsName: string;
  title: string;
  articleId: string;
  version: number;
  transactionId: string;
  createdAt: string;
}

/** Newest first. Selects only what the public list may show: no buyer, key or signature. */
export async function listPublicTransactions(
  db: D1Database,
  limit: number,
): Promise<PublicTransactionRow[]> {
  const rows = await db
    .prepare(
      `SELECT e.article_id,e.version,e.transaction_id,e.created_at,v.price_atomic,v.title,a.seller_ens_name
       FROM entitlements e JOIN article_versions v ON v.article_id=e.article_id AND v.version=e.version
       JOIN articles r ON r.id=e.article_id JOIN authors a ON a.id=r.author_id
       ORDER BY e.created_at DESC LIMIT ?1`,
    )
    .bind(limit)
    .all<Row>();
  return rows.results.map((r) => ({
    priceAtomic: r.price_atomic as string,
    title: r.title as string,
    sellerEnsName: r.seller_ens_name as string,
    articleId: r.article_id as string,
    version: r.version as number,
    transactionId: r.transaction_id as string,
    createdAt: r.created_at as string,
  }));
}

export interface AuthorRow {
  id: string;
  sellerEnsName: string;
  payToAccountId: string;
  usdcAssociated: boolean;
  usdcCheckedAt: string | null;
}

export async function getAuthor(db: D1Database, id: string): Promise<AuthorRow | null> {
  const row = await db.prepare("SELECT * FROM authors WHERE id = ?1").bind(id).first<Row>();
  return row
    ? {
        id: row.id as string,
        sellerEnsName: row.seller_ens_name as string,
        payToAccountId: row.pay_to_account_id as string,
        usdcAssociated: row.usdc_associated === 1,
        usdcCheckedAt: (row.usdc_checked_at as string | null) ?? null,
      }
    : null;
}

export async function getArticleOwner(
  db: D1Database,
  articleId: string,
): Promise<{ authorId: string; status: "draft" | "published" | "unlisted" } | null> {
  const row = await db
    .prepare("SELECT author_id, status FROM articles WHERE id = ?1")
    .bind(articleId)
    .first<Row>();
  return row
    ? {
        authorId: row.author_id as string,
        status: row.status as "draft" | "published" | "unlisted",
      }
    : null;
}

export async function latestVersionNumber(db: D1Database, articleId: string): Promise<number> {
  const row = await db
    .prepare("SELECT MAX(version) AS v FROM article_versions WHERE article_id = ?1")
    .bind(articleId)
    .first<Row>();
  return (row?.v as number | null) ?? 0;
}

/** Creates an article and its first version together. The version starts `stored`, not sellable. */
export async function insertArticleWithVersion(
  db: D1Database,
  article: { id: string; authorId: string },
  v: Parameters<typeof insertVersion>[1],
): Promise<void> {
  await db.batch([
    db
      .prepare("INSERT INTO articles (id, author_id, status) VALUES (?1, ?2, 'published')")
      .bind(article.id, article.authorId),
    db
      .prepare(
        `INSERT INTO article_versions
           (article_id, version, title, preview_json, price_atomic, body_sha256, body_r2_key)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`,
      )
      .bind(
        v.articleId,
        v.version,
        v.title,
        v.previewJson,
        v.priceAtomic,
        v.bodySha256,
        v.bodyR2Key,
      ),
  ]);
}

export async function setArticleStatus(
  db: D1Database,
  articleId: string,
  status: "published" | "unlisted",
): Promise<void> {
  await db.prepare("UPDATE articles SET status = ?2 WHERE id = ?1").bind(articleId, status).run();
}

export interface OwnArticleRow {
  articleId: string;
  status: "draft" | "published" | "unlisted";
  version: number;
  title: string;
  priceAtomic: string;
  state: VersionState;
  bodySha256: string;
}

/** Every version of every article of one author, newest article first. */
export async function listOwnVersions(db: D1Database, authorId: string): Promise<OwnArticleRow[]> {
  const rows = await db
    .prepare(
      `SELECT a.id AS article_id, a.status, v.version, v.title, v.price_atomic, v.state, v.body_sha256
       FROM articles a JOIN article_versions v ON v.article_id = a.id
       WHERE a.author_id = ?1 ORDER BY a.rowid DESC, v.version DESC`,
    )
    .bind(authorId)
    .all<Row>();
  return rows.results.map((r) => ({
    articleId: r.article_id as string,
    status: r.status as OwnArticleRow["status"],
    version: r.version as number,
    title: r.title as string,
    priceAtomic: r.price_atomic as string,
    state: r.state as VersionState,
    bodySha256: r.body_sha256 as string,
  }));
}

/** Remembers whether the author's payee account holds the payment asset association. */
export async function setUsdcAssociation(
  db: D1Database,
  authorId: string,
  associated: boolean,
  checkedAt: string,
): Promise<void> {
  await db
    .prepare("UPDATE authors SET usdc_associated = ?2, usdc_checked_at = ?3 WHERE id = ?1")
    .bind(authorId, associated ? 1 : 0, checkedAt)
    .run();
}

export interface ChallengeRow {
  nonce: string;
  articleId: string;
  version: number;
  origin: string;
  expiresAt: string;
  consumedAt: string | null;
}

export async function getChallenge(db: D1Database, nonce: string): Promise<ChallengeRow | null> {
  const r = await db
    .prepare("SELECT * FROM redeem_challenges WHERE nonce = ?1")
    .bind(nonce)
    .first<Row>();
  return r
    ? {
        nonce: r.nonce as string,
        articleId: r.article_id as string,
        version: r.version as number,
        origin: r.origin as string,
        expiresAt: r.expires_at as string,
        consumedAt: (r.consumed_at as string | null) ?? null,
      }
    : null;
}

export interface EntitlementRow {
  buyerAccountId: string;
  articleId: string;
  version: number;
  transactionId: string;
  buyerPublicKey: string;
}

export async function getEntitlementByTransaction(
  db: D1Database,
  transactionId: string,
): Promise<EntitlementRow | null> {
  const r = await db
    .prepare("SELECT * FROM entitlements WHERE transaction_id = ?1")
    .bind(transactionId)
    .first<Row>();
  return r
    ? {
        buyerAccountId: r.buyer_account_id as string,
        articleId: r.article_id as string,
        version: r.version as number,
        transactionId: r.transaction_id as string,
        buyerPublicKey: r.buyer_public_key as string,
      }
    : null;
}

/**
 * The order saved before settling (state `settling`) for this buyer's version, if the settlement
 * was never recorded. Its recovery facts say who the payer is.
 */
export async function getSettlingOrder(
  db: D1Database,
  articleId: string,
  version: number,
): Promise<OrderRow[]> {
  const rows = await db
    .prepare(
      `SELECT * FROM orders WHERE article_id = ?1 AND version = ?2 AND state = 'settling'
         AND recovery_json IS NOT NULL ORDER BY created_at DESC`,
    )
    .bind(articleId, version)
    .all<Row>();
  return rows.results.map(toOrder);
}

/** Every sellable version of one article, newest first, with the author's name. */
export async function listArticleVersions(
  db: D1Database,
  articleId: string,
): Promise<SellableRow[]> {
  const rows = await db
    .prepare(
      `SELECT v.*, a.seller_ens_name FROM article_versions v
         JOIN articles r ON r.id = v.article_id
         JOIN authors a ON a.id = r.author_id
       WHERE v.article_id = ?1 AND v.state = 'sellable' AND r.status = 'published'
       ORDER BY v.version DESC`,
    )
    .bind(articleId)
    .all<Row>();
  return rows.results.map((r) => ({
    version: toVersion(r),
    sellerEnsName: r.seller_ens_name as string,
  }));
}
