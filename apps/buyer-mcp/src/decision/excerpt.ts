import type { Decision, PublicExcerpt } from "@fetchdog/shared";
import { z } from "zod";

// The local AI compares the user's request with public text. Its semantic interpretation is
// explicit input; the following gates never inspect the paid body or make a model call.
export const ReadingReviewSchema = z.object({
  goal: z.string().trim().min(1).max(600),
  fit: z.enum(["supported", "unsupported", "clarify"]),
  evidence: z.string().trim().max(480),
  freeAnswer: z.string().trim().max(600).optional(),
  paidNeed: z.string().trim().max(600).optional(),
  question: z.string().trim().max(300).optional(),
});
export type ReadingReview = z.infer<typeof ReadingReviewSchema>;

export function assessExcerpt(
  preview: PublicExcerpt,
  review: ReadingReview | undefined,
  price: string,
  remaining: bigint,
): Decision {
  const reasons: Decision["reasons"] = [];
  if (!review) return { outcome: "skip", reasons: [{ field: "readingReview", result: "unknown" }] };
  if (review.fit === "clarify" && review.question) {
    return {
      outcome: "ask_one",
      question: review.question,
      reasons: [{ field: "goal", result: "unknown" }],
    };
  }
  if (
    review.fit !== "supported" ||
    review.evidence.trim().length < 4 ||
    !preview.excerpt.includes(review.evidence)
  ) {
    return { outcome: "skip", reasons: [{ field: "excerpt", result: "mismatch" }] };
  }
  reasons.push({ field: "excerpt", result: "match" });
  if (review.freeAnswer)
    return {
      outcome: "answer_free",
      reasons,
      answer: review.freeAnswer,
      evidence: review.evidence,
    };
  if (!review.paidNeed)
    return { outcome: "skip", reasons: [...reasons, { field: "paidNeed", result: "unknown" }] };
  if (BigInt(price) > remaining)
    return { outcome: "skip", reasons: [...reasons, { field: "budget", result: "mismatch" }] };
  return {
    outcome: "buy",
    reasons,
    evidence: review.evidence,
    purchaseReason: review.goal,
    unknowns: [review.paidNeed],
    priceAtomic: price,
  };
}
