// Hand-built ABI encodings and fake clients for the shared-package unit tests.
// No network access: the ENS client and the Mirror Node `fetch` are replaced by fakes.

const word = (hex: string): string => hex.replace(/^0x/, "").padStart(64, "0");

export const encodeAddress = (address: string): string => `0x${word(address)}`;

export const encodeBytes = (hex: string): string => {
  const body = hex.replace(/^0x/, "");
  const padded = body.padEnd(Math.ceil(body.length / 64) * 64, "0");
  return `0x${word("20")}${word((body.length / 2).toString(16))}${padded}`;
};

export const encodeString = (text: string): string => {
  const hex = Array.from(new TextEncoder().encode(text), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  return encodeBytes(hex);
};

export const SELECTORS = {
  ownerOf: "0x6352211e",
  getAgentWallet: "0x00339509",
  tokenURI: "0xc87b56dd",
} as const;

export const jsonResponse = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

export type Routes = Record<string, (url: URL, init?: RequestInit) => Response>;

/** A fake `fetch` that answers by URL path (with query), failing loudly on anything unexpected. */
export const fakeFetch =
  (routes: Routes): typeof fetch =>
  async (input, init) => {
    const url = new URL(
      typeof input === "string" ? input : input instanceof URL ? input.href : input.url,
    );
    const handler = routes[`${url.pathname}${url.search}`] ?? routes[url.pathname];
    if (!handler) throw new Error(`unexpected request: ${url.pathname}${url.search}`);
    return handler(url, init);
  };
