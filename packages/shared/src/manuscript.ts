import { ExcerptSchema, excerptFromBody, type PublicExcerpt } from "./excerpt.ts";
import type { VerificationConditions } from "./schemas.ts";

// What an author submits for an article, and the check that every required item is there (FR-002).
// The API and the author's form use the same check; the API's answer to a failing manuscript is a
// 422 that lists every missing item.

interface ManuscriptBody {
  title: string;
  markdown: string;
  /** Atomic units of the test USDC (0.01 = "10000"). */
  priceAtomic: string;
}
export type Manuscript = ManuscriptBody &
  ({ conditions: VerificationConditions } | { publicPreview: PublicExcerpt });

export type ManuscriptCheck =
  | { ok: true; manuscript: Manuscript }
  | { ok: false; missing: string[] };

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const text = (v: unknown): v is string => typeof v === "string" && v.trim() !== "";

function textList(v: unknown): string[] | null {
  return Array.isArray(v) && v.every(text) ? (v as string[]) : null;
}

export function validateManuscript(input: unknown): ManuscriptCheck {
  const body = isRecord(input) ? input : {};
  const c = isRecord(body.conditions) ? body.conditions : {};
  const missing: string[] = [];
  const need = (ok: boolean, path: string) => {
    if (!ok) missing.push(path);
  };

  need(text(body.title), "title");
  need(text(body.markdown), "markdown");
  need(
    typeof body.priceAtomic === "string" && /^[1-9][0-9]*$/.test(body.priceAtomic),
    "priceAtomic",
  );
  if ("publicPreview" in body) {
    if ("conditions" in body) missing.push("conditions");
    const preview = ExcerptSchema.safeParse(body.publicPreview);
    if (!preview.success)
      missing.push(...preview.error.issues.map((issue) => String(issue.path[0] ?? "excerpt")));
    else if (
      !excerptFromBody(preview.data.excerpt, typeof body.markdown === "string" ? body.markdown : "")
    )
      missing.push("excerpt");
    if (!preview.success || missing.length) return { ok: false, missing };
    return {
      ok: true,
      manuscript: {
        title: body.title as string,
        markdown: body.markdown as string,
        priceAtomic: body.priceAtomic as string,
        publicPreview: preview.data,
      },
    };
  }
  need(text(c.sdk), "conditions.sdk");
  need(text(c.sdkVersion), "conditions.sdkVersion");
  need(text(c.environment), "conditions.environment");
  need(text(c.operation), "conditions.operation");
  const evidence = textList(c.evidenceKinds);
  need(evidence !== null && evidence.length > 0, "conditions.evidenceKinds");
  const exclusions = textList(c.exclusions);
  need(exclusions !== null, "conditions.exclusions");
  if (missing.length > 0) return { ok: false, missing };

  return {
    ok: true,
    manuscript: {
      title: body.title as string,
      markdown: body.markdown as string,
      priceAtomic: body.priceAtomic as string,
      conditions: {
        sdk: c.sdk as string,
        sdkVersion: c.sdkVersion as string,
        environment: c.environment as string,
        operation: c.operation as string,
        evidenceKinds: evidence ?? [],
        exclusions: exclusions ?? [],
      },
    },
  };
}
