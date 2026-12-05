// The text a buyer signs to redeem a purchase (research R-08). The server issues it with a one-time
// nonce; the buyer rebuilds it from what it knows and signs only if the two are identical, so it
// never signs text the server chose freely. The signature binds the article version, the
// transaction, the service's origin, the nonce and its expiry.

export interface RedeemMessageInput {
  articleId: string;
  version: number;
  transactionId: string;
  origin: string;
  nonce: string;
  expiresAt: string;
}

export function redeemMessage(input: RedeemMessageInput): string {
  return [
    "FetchDog redeem v1",
    `article: ${input.articleId}`,
    `version: ${input.version}`,
    `transaction: ${input.transactionId}`,
    `origin: ${input.origin}`,
    `nonce: ${input.nonce}`,
    `expires: ${input.expiresAt}`,
  ].join("\n");
}
