// Minimal typing for node:sqlite (used only to run the real D1 schema in tests).
declare module "node:sqlite" {
  export interface StatementSync {
    get(...params: unknown[]): Record<string, unknown> | undefined;
    all(...params: unknown[]): Record<string, unknown>[];
    run(...params: unknown[]): { changes: number | bigint; lastInsertRowid: number | bigint };
  }
  export class DatabaseSync {
    constructor(path: string);
    exec(sql: string): void;
    prepare(sql: string): StatementSync;
    close(): void;
  }
}

// Vite `?raw` import of the real migration file.
declare module "*.sql?raw" {
  const sql: string;
  export default sql;
}
