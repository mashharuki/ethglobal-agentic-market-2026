import { z } from "zod";

// The message an author writes to the HCS topic for one article version. Anyone can read it from
// the Mirror Node and compare `bodySha256` with the SHA-256 of the body they received (FR-004).
// The CLI that writes it and the API that confirms it both use this one definition.

export const VersionRecordSchema = z.object({
  v: z.literal(1),
  type: z.literal("article-version"),
  articleId: z.string().min(1),
  version: z.number().int().min(1),
  bodySha256: z.string().regex(/^[0-9a-f]{64}$/),
});

export type VersionRecord = z.infer<typeof VersionRecordSchema>;

/** The exact text written to HCS. Key order is fixed so the same version gives the same bytes. */
export function encodeVersionRecord(input: Omit<VersionRecord, "v" | "type">): string {
  const record: VersionRecord = {
    v: 1,
    type: "article-version",
    articleId: input.articleId,
    version: input.version,
    bodySha256: input.bodySha256,
  };
  return JSON.stringify(VersionRecordSchema.parse(record));
}

/** Parses an HCS message; null when it is not a version record. */
export function parseVersionRecord(message: string): VersionRecord | null {
  try {
    const parsed = VersionRecordSchema.safeParse(JSON.parse(message));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
