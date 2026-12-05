import {
  createEnsReader,
  createMirrorClient,
  type ResolveOutcome,
  resolveSeller,
} from "@fetchdog/shared";
import { Stack, Text } from "lism-css/react";
import { useState } from "react";
import { createPublicClient, http } from "viem";
import { sepolia } from "viem/chains";
import { config } from "../config.ts";
import { useI18n } from "../i18n/I18n.tsx";
import { vars } from "../ui/parts.tsx";
import { AskSeller } from "./AskSeller.tsx";
import { describeResolution, type RowStatus } from "./model.ts";

// Name resolution in the browser, with no login: type a seller's ENS name and see what the buyer
// sees before it signs. Everything is read from ENS (Sepolia) and the Mirror Node at this moment;
// nothing is cached or built in (FR-015, FR-023).

const PAYMENT_CHAIN_ID = 296; // Hedera Testnet as an EVM chain id (ENSIP-11 coin type)
const MARK: Record<RowStatus, string> = { ok: "✓", fail: "✕", missing: "―" };
const MARK_KEY = {
  ok: "resolve.mark.ok",
  fail: "resolve.mark.fail",
  missing: "resolve.mark.missing",
} as const;
const EXAMPLE = "alice.fetchdog.eth";

export function ResolvePage() {
  const { t } = useI18n();
  const initial = new URLSearchParams(window.location.search).get("name") ?? "";
  const [name, setName] = useState(initial);
  const [state, setState] = useState<
    | { kind: "idle" }
    | { kind: "loading" }
    | { kind: "done"; outcome: ResolveOutcome; ms: number }
    | { kind: "error"; message: string }
  >({ kind: "idle" });

  const resolve = async (target: string) => {
    setState({ kind: "loading" });
    const started = Date.now();
    try {
      const outcome = await resolveSeller(
        {
          ens: createEnsReader(
            createPublicClient({ chain: sepolia, transport: http(config.sepoliaRpcUrl) }),
          ),
          mirror: createMirrorClient(config.mirrorUrl),
          paymentChainId: PAYMENT_CHAIN_ID,
        },
        target,
      );
      setState({ kind: "done", outcome, ms: Date.now() - started });
    } catch (error) {
      setState({ kind: "error", message: error instanceof Error ? error.message : String(error) });
    }
  };

  const view = state.kind === "done" ? describeResolution(state.outcome, t) : null;
  const allOk = view?.rows.every((row) => row.status === "ok") ?? false;
  return (
    <Stack g="30">
      <div className="c--console">
        <Stack g="25" p="40">
          <div className="c--sectionHead">
            <h2 id="resolve-title">{t("resolve.title")}</h2>
            <span className="b--chip b--chip--ens">{t("resolve.chip")}</span>
          </div>
          <Text fz="s" style={{ opacity: 0.85 }}>
            {t("resolve.lead")}
          </Text>
          <form
            className="c--console_input"
            onSubmit={(e) => {
              e.preventDefault();
              void resolve(name);
            }}
          >
            <label style={{ position: "absolute", clip: "rect(0 0 0 0)" }} htmlFor="ens-name">
              {t("resolve.inputLabel")}
            </label>
            <input
              id="ens-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={EXAMPLE}
              autoComplete="off"
              spellCheck={false}
            />
            <button
              type="submit"
              className="b--btn b--btn--gold"
              disabled={state.kind === "loading" || name.trim() === ""}
            >
              {state.kind === "loading" ? <span className="c--spin" /> : null}
              {state.kind === "loading" ? t("resolve.loading") : t("resolve.submit")}
            </button>
            <button
              type="button"
              className="b--btn b--btn--ghost"
              onClick={() => {
                setName(EXAMPLE);
                void resolve(EXAMPLE);
              }}
            >
              {t("resolve.example", { name: EXAMPLE })}
            </button>
          </form>
          <div aria-live="polite">
            {state.kind === "error" && (
              <div className="c--check c--check--fail">
                <span className="c--check_mark">✕</span>
                <span className="c--check_label">{t("resolve.errorTitle")}</span>
                <span className="c--check_detail">{state.message}</span>
              </div>
            )}
            {view !== null && state.kind === "done" && (
              <Stack g="15">
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    gap: "var(--s15)",
                    alignItems: "center",
                  }}
                >
                  <span className={`b--chip ${allOk ? "b--chip--ok" : "b--chip--warn"}`}>
                    {allOk ? t("resolve.allOk") : t("resolve.attention")}
                  </span>
                  <strong>{view.summary}</strong>
                  <span style={{ opacity: 0.7, fontSize: "var(--fz--xs)" }}>
                    {t("resolve.took", { s: (state.ms / 1000).toFixed(1) })}
                  </span>
                </div>
                <Stack g="10">
                  {view.rows.map((row, i) => (
                    <div
                      key={row.id}
                      className={`c--check c--check--${row.status}`}
                      style={vars({ "--i": i })}
                    >
                      <span className="c--check_mark" title={t(MARK_KEY[row.status])}>
                        {MARK[row.status]}
                      </span>
                      <span className="c--check_label">{row.label}</span>
                      {row.value !== null && (
                        <span className="c--check_value">
                          {row.href === undefined ? (
                            row.value
                          ) : (
                            <a href={row.href} target="_blank" rel="noreferrer noopener">
                              {row.value}
                            </a>
                          )}
                        </span>
                      )}
                      {row.detail !== undefined && (
                        <span className="c--check_detail">{row.detail}</span>
                      )}
                    </div>
                  ))}
                </Stack>
              </Stack>
            )}
          </div>
        </Stack>
      </div>
      {state.kind === "done" && state.outcome.kind === "resolved" && (
        <AskSeller endpoint={state.outcome.resolution.mcpEndpoint} />
      )}
    </Stack>
  );
}
