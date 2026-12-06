import { DatabaseSync } from "node:sqlite";
import migration from "../../../apps/api/migrations/0001_init.sql?raw";
import registrationMigration from "../../../apps/api/migrations/0002_author_registration.sql?raw";

import feeMigration from "../../../apps/api/migrations/0003_author_fee_grants.sql?raw";

import buyerMigration from "../../../apps/api/migrations/0004_buyer_sessions.sql?raw";

import offlineMigration from "../../../apps/api/migrations/0005_offline_buyer.sql?raw";

import readerMigration from "../../../apps/api/migrations/0006_reader_authorizations.sql?raw";

// A small D1 look-alike over a real in-memory SQLite database that has the real migration
// applied, so constraints (unique indexes, CHECKs, foreign keys) behave as they do in D1.

class Statement {
  private params: unknown[] = [];
  private readonly db: DatabaseSync;
  readonly sql: string;
  constructor(db: DatabaseSync, sql: string) {
    this.db = db;
    this.sql = sql;
  }
  bind(...params: unknown[]): Statement {
    const next = new Statement(this.db, this.sql);
    next.params = params;
    return next;
  }
  async first<T>(): Promise<T | null> {
    return (this.db.prepare(this.sql).get(...this.params) as T | undefined) ?? null;
  }
  async all<T>() {
    return { results: this.db.prepare(this.sql).all(...this.params) as T[] };
  }
  async run() {
    const result = this.db.prepare(this.sql).run(...this.params);
    return { success: true, meta: { changes: Number(result.changes) } };
  }
}

export function createFakeD1(): D1Database {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  db.exec(migration);
  db.exec(registrationMigration);
  db.exec(feeMigration);
  db.exec(buyerMigration);
  db.exec(offlineMigration);
  db.exec(readerMigration);
  const fake = {
    prepare: (sql: string) => new Statement(db, sql),
    async batch(statements: Statement[]) {
      db.exec("BEGIN");
      try {
        const results = [];
        for (const statement of statements) results.push(await statement.run());
        db.exec("COMMIT");
        return results;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
  };
  return fake as unknown as D1Database;
}

/** In-memory R2 look-alike: `put` with `onlyIf.etagDoesNotMatch: "*"` refuses to overwrite. */
export function createFakeR2(): R2Bucket {
  const objects = new Map<string, string>();
  const fake = {
    async put(key: string, value: string, options?: { onlyIf?: { etagDoesNotMatch?: string } }) {
      if (options?.onlyIf?.etagDoesNotMatch === "*" && objects.has(key)) return null;
      objects.set(key, value);
      return { key };
    },
    async get(key: string) {
      const value = objects.get(key);
      return value === undefined ? null : { text: async () => value };
    },
    tamper(key: string, value: string) {
      objects.set(key, value);
    },
  };
  return fake as unknown as R2Bucket;
}

export const tamperR2 = (bucket: R2Bucket, key: string, value: string): void =>
  (bucket as unknown as { tamper(k: string, v: string): void }).tamper(key, value);
