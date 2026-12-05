import type { PrivyConfig } from "../config";
import { type AuthorVerifier, bearerToken, isOperatorToken } from "./author";
import { createPrivyVerifier } from "./privy";

// Who is calling an author route: the operator (a Wrangler secret) or a logged-in author (a Privy
// access token). Tests pass their own verifier.

export interface Session {
  authorId: string;
  operator: boolean;
}

const privyVerifiers = new Map<string, AuthorVerifier>();

function privyVerifier(config: PrivyConfig): AuthorVerifier {
  const id = `${config.appId}|${config.verificationKeyPem}`;
  let verifier = privyVerifiers.get(id);
  if (verifier === undefined) {
    verifier = createPrivyVerifier({
      appId: config.appId,
      verificationKeyPem: config.verificationKeyPem,
    });
    privyVerifiers.set(id, verifier);
  }
  return verifier;
}

export async function authenticate(input: {
  authorization: string | undefined;
  operatorToken: string | undefined;
  privy: PrivyConfig | null;
  verifyAuthor?: AuthorVerifier | undefined;
}): Promise<Session | null> {
  const token = bearerToken(input.authorization);
  if (token === null) return null;
  if (isOperatorToken(token, input.operatorToken)) return { authorId: "operator", operator: true };
  const verify = input.verifyAuthor ?? (input.privy === null ? null : privyVerifier(input.privy));
  const author = verify === null ? null : await verify(token);
  return author === null ? null : { authorId: author.authorId, operator: false };
}
