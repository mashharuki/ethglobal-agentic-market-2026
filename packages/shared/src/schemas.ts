import type { components as BackendComponents } from "@fetchdog/openapi/backend";
import type { components as McpComponents } from "@fetchdog/openapi/mcp";
import { z } from "zod";

// Zod schemas for the contracts in packages/openapi. The generated types are the source of
// truth (constitution III); each schema below is checked against its generated type at
// compile time, so the two cannot drift apart.

import { ExcerptSchema } from "./excerpt.ts";

const atomicAmount = z.string().regex(/^[0-9]+$/);
const sha256Hex = z.string().regex(/^[0-9a-f]{64}$/);

export const HcsRefSchema = z.object({
  topicId: z.string(),
  sequence: z.number().int(),
  consensusTimestamp: z.string().optional(),
});

export const VerificationConditionsSchema = z.object({
  sdk: z.string(),
  sdkVersion: z.string(),
  environment: z.string(),
  operation: z.string(),
  evidenceKinds: z.array(z.string()).min(1),
  exclusions: z.array(z.string()),
});

export const PreviewSchema = z.object({
  id: z.string(),
  version: z.number().int(),
  title: z.string(),
  sellerEnsName: z.string(),
  conditions: VerificationConditionsSchema,
  priceAtomic: atomicAmount,
  bodySha256: sha256Hex,
  hcs: HcsRefSchema,
});

export const ArticlePreviewSchema = z.union([
  PreviewSchema,
  PreviewSchema.omit({ conditions: true }).extend({ publicPreview: ExcerptSchema }),
]);
export type ArticlePreview = z.infer<typeof ArticlePreviewSchema>;

export const QuoteSchema = z.object({
  orderId: z.string(),
  articleId: z.string(),
  version: z.number().int(),
  bodySha256: z.string(),
  priceAtomic: z.string(),
  asset: z.string(),
  network: z.string(),
  payTo: z.string(),
});

export const PurchaseSchema = z.object({
  articleId: z.string(),
  version: z.number().int(),
  markdown: z.string(),
  bodySha256: z.string(),
  transactionId: z.string(),
  hcs: HcsRefSchema,
});

export const LocalFactsSchema = z.object({
  errorKind: z.enum(["runtime", "build", "unknown"]),
  method: z.string().optional(),
  argumentShape: z.string().optional(),
  errorName: z.string().optional(),
  sdk: z.string(),
  sdkVersion: z.string(),
  attachedPermissionFunctions: z.array(z.string()).optional(),
});

export const DecisionSchema = z.object({
  outcome: z.enum(["answer_free", "ask_one", "buy", "skip"]),
  reasons: z.array(
    z.object({
      field: z.string(),
      result: z.enum(["match", "mismatch", "excluded", "unknown"]),
    }),
  ),
  question: z.string().optional(),
  answer: z.string().optional(),
  evidence: z.string().optional(),
  purchaseReason: z.string().optional(),
  unknowns: z.array(z.string()).optional(),
  priceAtomic: z.string().optional(),
});

export const SellerResolutionSchema = z.object({
  ensName: z.string(),
  mcpEndpoint: z.url(),
  payTo: z.object({ evmAddress: z.string(), hederaAccountId: z.string() }),
  paymentPreference: z.object({ chainId: z.number().int(), asset: z.string() }),
  identity: z.object({
    registry: z.string(),
    agentId: z.string(),
    ensToRegistry: z.boolean(),
    registryToEns: z.boolean(),
    walletMatchesPayTo: z.boolean(),
  }),
});

export type VerificationConditions = z.infer<typeof VerificationConditionsSchema>;
export type Preview = z.infer<typeof PreviewSchema>;
export type Quote = z.infer<typeof QuoteSchema>;
export type Purchase = z.infer<typeof PurchaseSchema>;
export type LocalFacts = z.infer<typeof LocalFactsSchema>;
export type Decision = z.infer<typeof DecisionSchema>;
export type SellerResolution = z.infer<typeof SellerResolutionSchema>;

// Compile-time check: each inferred type and its generated type must be assignable both ways.
type Mutual<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
type Assert<T extends true> = T;

export type SchemaMatchesContract = [
  Assert<Mutual<VerificationConditions, BackendComponents["schemas"]["VerificationConditions"]>>,
  Assert<Mutual<ArticlePreview, BackendComponents["schemas"]["ArticlePreview"]>>,
  Assert<Mutual<Preview, BackendComponents["schemas"]["Preview"]>>,
  Assert<Mutual<Quote, BackendComponents["schemas"]["Quote"]>>,
  Assert<Mutual<Purchase, BackendComponents["schemas"]["Purchase"]>>,
  Assert<Mutual<LocalFacts, McpComponents["schemas"]["LocalFacts"]>>,
  Assert<Mutual<Decision, McpComponents["schemas"]["Decision"]>>,
  Assert<Mutual<SellerResolution, McpComponents["schemas"]["SellerResolution"]>>,
];
