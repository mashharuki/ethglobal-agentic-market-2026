import { z } from "zod";

// What the buyer has spent, one line per order, in a local file that is separate from the key
// (research R-07). Budget decisions stay on the developer's machine (FR-008, FR-013).

const EntrySchema = z.object({
  orderId: z.string(),
  articleId: z.string(),
  version: z.number().int(),
  amountAtomic: z.string().regex(/^[0-9]+$/),
  transactionId: z.string(),
  at: z.string(),
});

export type SpendEntry = z.infer<typeof EntrySchema>;

/** Where the lines live. The real one is a file; tests use memory. */
export interface SpendStore {
  read(): Promise<string>;
  append(line: string): Promise<void>;
}

export function createSpendLedger(store: SpendStore) {
  async function entries(): Promise<SpendEntry[]> {
    const seen = new Set<string>();
    const result: SpendEntry[] = [];
    for (const line of (await store.read()).split("\n")) {
      if (line.trim() === "") continue;
      try {
        const parsed = EntrySchema.safeParse(JSON.parse(line));
        if (parsed.success && !seen.has(parsed.data.orderId)) {
          seen.add(parsed.data.orderId);
          result.push(parsed.data);
        }
      } catch {
        // a damaged line is skipped
      }
    }
    return result;
  }

  async function totalSpent(): Promise<bigint> {
    return (await entries()).reduce((sum, e) => sum + BigInt(e.amountAtomic), 0n);
  }

  return {
    totalSpent,
    async remaining(budgetAtomic: string): Promise<bigint> {
      const left = BigInt(budgetAtomic) - (await totalSpent());
      return left > 0n ? left : 0n;
    },
    async record(entry: SpendEntry): Promise<void> {
      const parsed = EntrySchema.parse(entry);
      if ((await entries()).some((e) => e.orderId === parsed.orderId)) return;
      await store.append(JSON.stringify(parsed));
    },
  };
}

/** The real store: an append-only JSON-lines file next to the project, not next to the key. */
export function createFileSpendStore(
  path: string,
  fs: {
    readFile(path: string, encoding: "utf8"): Promise<string>;
    appendFile(path: string, data: string, encoding: "utf8"): Promise<void>;
    mkdir(path: string, options: { recursive: boolean }): Promise<unknown>;
    dirname(path: string): string;
  },
): SpendStore {
  return {
    read: () => fs.readFile(path, "utf8").catch(() => ""),
    async append(line) {
      await fs.mkdir(fs.dirname(path), { recursive: true });
      await fs.appendFile(path, `${line}\n`, "utf8");
    },
  };
}
