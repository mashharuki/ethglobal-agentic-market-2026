import {
  createEnsReader,
  createMirrorClient,
  type ResolveOutcome,
  resolveSeller,
} from "@fetchdog/shared";
import { Heading, Stack, Text } from "lism-css/react";
import { useState } from "react";
import { createPublicClient, http } from "viem";
import { sepolia } from "viem/chains";
import { config } from "../config.ts";
import { AskSeller } from "./AskSeller.tsx";
import { describeResolution, type RowStatus } from "./model.ts";

// Name resolution in the browser, with no login: type a seller's ENS name and see what the buyer
// sees before it signs. Everything is read from ENS (Sepolia) and the Mirror Node at this moment;
// nothing is cached or built in (FR-015, FR-023).

const PAYMENT_CHAIN_ID = 296; // Hedera Testnet as an EVM chain id (ENSIP-11 coin type)
const MARK: Record<RowStatus, string> = { ok: "✓ 一致", fail: "✕ 不一致", missing: "― 欠落" };
const EXAMPLE = "alice.fetchdog.eth";

export function ResolvePage() {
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

  const view = state.kind === "done" ? describeResolution(state.outcome) : null;
  return (
    <Stack as="section" aria-labelledby="resolve-title" g="15">
      <Heading id="resolve-title" level="2" fz="m">
        名前から販売者を確かめる
      </Heading>
      <Text c="text-2" fz="s">
        ENS の名前を入れると、買い手が署名の前に確かめる項目を、いまの ENS
        と登録簿から読んで表示します。ログインは要りません。
      </Text>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void resolve(name);
        }}
      >
        <label>
          ENS の名前　
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={EXAMPLE}
            size={30}
          />
        </label>{" "}
        <button type="submit" disabled={state.kind === "loading" || name.trim() === ""}>
          {state.kind === "loading" ? "確認中…" : "確かめる"}
        </button>{" "}
        <button
          type="button"
          onClick={() => {
            setName(EXAMPLE);
            void resolve(EXAMPLE);
          }}
        >
          例：{EXAMPLE}
        </button>
      </form>
      <div aria-live="polite">
        {state.kind === "error" && <Text>読み取れませんでした：{state.message}</Text>}
        {view !== null && state.kind === "done" && (
          <Stack g="10">
            <Text fw="bold">{view.summary}</Text>
            <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
              {view.rows.map((row) => (
                <li key={row.id} style={{ padding: "6px 0", borderBottom: "1px solid #e5e4e7" }}>
                  <strong>{MARK[row.status]}</strong>　{row.label}
                  {row.value !== null && (
                    <>
                      ：
                      {row.href === undefined ? (
                        row.value
                      ) : (
                        <a href={row.href} target="_blank" rel="noreferrer noopener">
                          {row.value}
                        </a>
                      )}
                    </>
                  )}
                  {row.detail !== undefined && (
                    <div style={{ fontSize: "0.85em", opacity: 0.7 }}>{row.detail}</div>
                  )}
                </li>
              ))}
            </ul>
            <Text c="text-2" fz="s">
              所要時間：{(state.ms / 1000).toFixed(1)} 秒
            </Text>
          </Stack>
        )}
      </div>
      {state.kind === "done" && state.outcome.kind === "resolved" && (
        <AskSeller endpoint={state.outcome.resolution.mcpEndpoint} />
      )}
    </Stack>
  );
}
