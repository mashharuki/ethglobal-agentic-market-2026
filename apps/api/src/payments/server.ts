import { HTTPFacilitatorClient, x402ResourceServer } from "@x402/core/server";
import { ExactHederaScheme } from "@x402/hedera/exact/server";
import type { PaymentConfig } from "../config";

// One x402 resource server per facilitator, created lazily and kept for the life of the isolate.
// It knows the facilitator's supported kinds (the fee payer the buyer needs in the 402), so the
// first payment route call after a cold start needs the facilitator to answer once.

export type PaymentServers = (config: PaymentConfig) => Promise<x402ResourceServer>;

export function createPaymentServers(): PaymentServers {
  const servers = new Map<string, Promise<x402ResourceServer>>();
  return (config) => {
    const known = servers.get(config.facilitatorUrl);
    if (known) return known;
    const server = new x402ResourceServer(
      new HTTPFacilitatorClient({ url: config.facilitatorUrl }),
    ).register(config.network as `${string}:${string}`, new ExactHederaScheme());
    const ready = server.initialize().then(() => server);
    // A failed start must not be remembered: the next request tries again.
    ready.catch(() => servers.delete(config.facilitatorUrl));
    servers.set(config.facilitatorUrl, ready);
    return ready;
  };
}
