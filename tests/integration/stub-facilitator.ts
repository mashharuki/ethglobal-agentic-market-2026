// A local stand-in for the x402 facilitator (Blocky402) so PR checks never touch a live network
// or a payment key (constitution IV). It follows the HTTP contract of @x402/core 2.33:
//   POST /verify    { x402Version, paymentPayload, paymentRequirements } -> { isValid, ... }
//   POST /settle    same body                                            -> { success, transaction, ... }
//   GET  /supported                                                      -> { kinds, extensions, signers }

type StubMode = "ok" | "verify_invalid" | "settle_fail" | "down";

interface Settlement {
  transaction: string;
  payer: string;
  amount: string;
  payTo: string;
  network: string;
}

export interface StubFacilitator {
  baseUrl: string;
  /** Drop-in `fetch` that routes calls under `baseUrl` to the stub. */
  fetch: typeof fetch;
  /** Switch behaviour between calls: normal, failed verification, failed settlement, outage. */
  mode: StubMode;
  calls: { verify: number; settle: number; supported: number };
  /** Successful settlements in order. A correct API settles a given order exactly once. */
  settlements: Settlement[];
  /** Holds every settle call until the returned function is called (to race concurrent buyers). */
  pauseSettlements(): () => void;
}

interface Requirements {
  scheme: string;
  network: string;
  asset: string;
  amount: string;
  payTo: string;
}

const NETWORK = "hedera:testnet";

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const asRequirements = (v: unknown): Requirements | null => {
  if (!isRecord(v)) return null;
  const { scheme, network, asset, amount, payTo } = v;
  if (
    typeof scheme !== "string" ||
    typeof network !== "string" ||
    typeof asset !== "string" ||
    typeof amount !== "string" ||
    !/^[0-9]+$/.test(amount) ||
    typeof payTo !== "string" ||
    payTo === ""
  ) {
    return null;
  }
  return { scheme, network, asset, amount, payTo };
};

const sameRequirements = (a: Requirements, b: Requirements): boolean =>
  a.scheme === b.scheme &&
  a.network === b.network &&
  a.asset === b.asset &&
  a.amount === b.amount &&
  a.payTo === b.payTo;

interface Parsed {
  required: Requirements;
  accepted: Requirements | null;
  payload: Record<string, unknown>;
}

async function parse(request: Request): Promise<Parsed | null> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return null;
  }
  if (!isRecord(body) || typeof body.x402Version !== "number") return null;
  const required = asRequirements(body.paymentRequirements);
  const payment = body.paymentPayload;
  if (!required || !isRecord(payment) || !isRecord(payment.payload)) return null;
  return { required, accepted: asRequirements(payment.accepted), payload: payment.payload };
}

export function createStubFacilitator(baseUrl = "http://facilitator.stub"): StubFacilitator {
  const settledPayloads = new Set<string>();
  let gate: Promise<void> | null = null;

  const stub: StubFacilitator = {
    baseUrl,
    mode: "ok",
    calls: { verify: 0, settle: 0, supported: 0 },
    settlements: [],
    pauseSettlements() {
      let resume = () => {};
      gate = new Promise<void>((resolve) => {
        resume = resolve;
      });
      return () => {
        resume();
        gate = null;
      };
    },
    fetch: async (input, init) => {
      const request = new Request(
        typeof input === "string" || input instanceof URL ? input : input.url,
        init,
      );
      const url = new URL(request.url);
      if (!request.url.startsWith(baseUrl)) return json({ error: "unknown_host" }, 502);
      const route = `${request.method} ${url.pathname}`;

      if (stub.mode === "down") return json({ error: "service_unavailable" }, 503);

      if (route === "GET /supported") {
        stub.calls.supported += 1;
        return json({
          kinds: [
            {
              x402Version: 2,
              scheme: "exact",
              network: NETWORK,
              extra: { feePayer: "0.0.7162784" },
            },
          ],
          extensions: [],
          signers: {},
        });
      }

      if (route !== "POST /verify" && route !== "POST /settle")
        return json({ error: "not_found" }, 404);
      const parsed = await parse(request);
      if (!parsed) return json({ error: "invalid_request" }, 400);

      if (route === "POST /verify") {
        stub.calls.verify += 1;
        if (stub.mode === "verify_invalid") {
          return json({
            isValid: false,
            invalidReason: "invalid_exact_hedera_payload_preflight_failed",
          });
        }
        if (parsed.required.scheme !== "exact" || parsed.required.network !== NETWORK) {
          return json({ isValid: false, invalidReason: "unsupported_scheme_or_network" });
        }
        if (!parsed.accepted || !sameRequirements(parsed.accepted, parsed.required)) {
          return json({ isValid: false, invalidReason: "payment_requirements_mismatch" });
        }
        return json({ isValid: true, payer: String(parsed.payload.payer ?? "0.0.9") });
      }

      stub.calls.settle += 1;
      if (gate) await gate;
      if (stub.mode === "settle_fail") {
        return json(
          {
            success: false,
            errorReason: "settle_failed",
            transaction: "",
            network: parsed.required.network,
          },
          400,
        );
      }
      const fingerprint = JSON.stringify(parsed.payload);
      if (settledPayloads.has(fingerprint)) {
        return json(
          {
            success: false,
            errorReason: "duplicate_settlement",
            transaction: "",
            network: parsed.required.network,
          },
          400,
        );
      }
      settledPayloads.add(fingerprint);
      const settlement: Settlement = {
        transaction: `0.0.9999@${1_700_000_000 + stub.settlements.length}.000000001`,
        payer: String(parsed.payload.payer ?? "0.0.9"),
        amount: parsed.required.amount,
        payTo: parsed.required.payTo,
        network: parsed.required.network,
      };
      stub.settlements.push(settlement);
      return json({
        success: true,
        transaction: settlement.transaction,
        network: settlement.network,
        payer: settlement.payer,
        amount: settlement.amount,
      });
    },
  };
  return stub;
}
