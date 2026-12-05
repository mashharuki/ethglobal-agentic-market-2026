// Who is calling an author route. The real check (a Privy access token, verified against Privy's
// keys) is T054; until it is plugged in, nobody is an author and author routes answer 401.

export type AuthorVerifier = (bearerToken: string) => Promise<{ authorId: string } | null>;

export const rejectAllAuthors: AuthorVerifier = async () => null;

/** The bearer token of an `Authorization` header, or null. */
export function bearerToken(header: string | undefined): string | null {
  const match = /^Bearer\s+(\S+)$/i.exec(header ?? "");
  return match?.[1] ?? null;
}

/**
 * True when `provided` equals the operator token. The comparison looks at every byte, so its time
 * does not reveal how much of a guess was right. Disabled (always false) when no token is set.
 */
export function isOperatorToken(provided: string, expected: string | undefined): boolean {
  if (expected === undefined || expected === "" || provided === "") return false;
  const a = new TextEncoder().encode(provided);
  const b = new TextEncoder().encode(expected);
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}
