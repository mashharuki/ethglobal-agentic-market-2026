import type { Decision, LocalFacts, Preview } from "@fetchdog/shared";
import { decide } from "../decision/rules.ts";

// `assess_article`: before any money moves, say what the article can confirm, what is still
// unknown and what it costs (FR-007, FR-009). The facts come from the buyer's AI; the rules are
// deterministic. The developer's code and error text are not an input here, only the facts.

export interface AssessDeps {
  getPreview(articleId: string, version: number): Promise<Preview | null>;
  /** What is left of the budget according to the local spend ledger. */
  remainingBudgetAtomic(budgetAtomic: string): Promise<bigint>;
}

export interface AssessInput {
  facts: LocalFacts;
  articleId: string;
  version: number;
  budgetAtomic: string;
}

export async function assessArticle(deps: AssessDeps, input: AssessInput): Promise<Decision> {
  const preview = await deps.getPreview(input.articleId, input.version);
  if (preview === null) {
    return {
      outcome: "skip",
      reasons: [{ field: "article", result: "mismatch" }],
      unknowns: ["the article version is not available for sale"],
    };
  }
  const remaining = await deps.remainingBudgetAtomic(input.budgetAtomic);
  return decide({ facts: input.facts, preview, budgetAtomic: remaining.toString() });
}
