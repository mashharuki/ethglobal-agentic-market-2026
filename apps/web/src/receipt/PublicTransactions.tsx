import { Heading, Stack, Text } from "lism-css/react";
import { useEffect, useState } from "react";
import { config } from "../config.ts";

// Past product purchases, for the live demo (FR-023): when, which article version, and the
// transaction to open on HashScan. The API never sends the body, the buyer, a key or a signature.

interface PublicTransaction {
  articleId: string;
  version: number;
  transactionId: string;
  consensusTimestamp: string;
}

const HASHSCAN = "https://hashscan.io/testnet/transaction";

/** `1796434543.608163030` -> a local date and time. */
const formatConsensusTime = (consensusTimestamp: string): string =>
  new Date(Number(consensusTimestamp.split(".")[0]) * 1000).toLocaleString("ja-JP");

export function PublicTransactions() {
  const [state, setState] = useState<
    { kind: "loading" } | { kind: "done"; list: PublicTransaction[] } | { kind: "error" }
  >({ kind: "loading" });

  useEffect(() => {
    fetch(`${config.apiBaseUrl}/api/transactions`)
      .then((r) =>
        r.ok
          ? (r.json() as Promise<PublicTransaction[]>)
          : Promise.reject(new Error(String(r.status))),
      )
      .then((list) => setState({ kind: "done", list }))
      .catch(() => setState({ kind: "error" }));
  }, []);

  return (
    <Stack as="section" aria-labelledby="tx-title" g="15">
      <Heading id="tx-title" level="2" fz="m">
        これまでの取引
      </Heading>
      {state.kind === "loading" && <Text>読み込み中…</Text>}
      {state.kind === "error" && (
        <Text>取引の一覧を読み込めませんでした（接続先：{config.apiBaseUrl}）。</Text>
      )}
      {state.kind === "done" && state.list.length === 0 && <Text>まだ取引はありません。</Text>}
      {state.kind === "done" && state.list.length > 0 && (
        <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
          {state.list.map((t) => (
            <li
              key={t.transactionId}
              style={{ padding: "6px 0", borderBottom: "1px solid #e5e4e7" }}
            >
              {formatConsensusTime(t.consensusTimestamp)}　{t.articleId}（版 {t.version}）　
              <a href={`${HASHSCAN}/${t.transactionId}`} target="_blank" rel="noreferrer noopener">
                取引（HashScan）
              </a>
            </li>
          ))}
        </ul>
      )}
    </Stack>
  );
}
