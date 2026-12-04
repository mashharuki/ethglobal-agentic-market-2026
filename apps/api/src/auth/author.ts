// Who is calling an author route. The real check (a Privy access token, verified against Privy's
// keys) is T054; until it is plugged in, nobody is an author and author routes answer 401.

export type AuthorVerifier = (bearerToken: string) => Promise<{ authorId: string } | null>;

export const rejectAllAuthors: AuthorVerifier = async () => null;

/** The bearer token of an `Authorization` header, or null. */
export function bearerToken(header: string | undefined): string | null {
  const match = /^Bearer\s+(\S+)$/i.exec(header ?? "");
  return match?.[1] ?? null;
}
