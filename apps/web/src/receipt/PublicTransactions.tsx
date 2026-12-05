import { Flex, Stack } from "lism-css/react";
import { useEffect, useState } from "react";
import { config } from "../config.ts";
import { vars } from "../ui/parts.tsx";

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
    <Stack g="30">
      <div className="c--sectionHead">
        <h2 id="tx-title">これまでの取引</h2>
        <span className="b--chip b--chip--gold">本文・買い手・鍵は載りません</span>
      </div>
      {state.kind === "loading" && <div className="c--skeleton" />}
      {state.kind === "error" && (
        <div className="c--empty">
          取引の一覧を読み込めませんでした（接続先：{config.apiBaseUrl}）。
        </div>
      )}
      {state.kind === "done" && state.list.length === 0 && (
        <div className="c--empty">
          まだ取引はありません。最初の 1 件を、あなたの AI が作れます。
        </div>
      )}
      {state.kind === "done" && state.list.length > 0 && (
        <ol className="c--timeline">
          {state.list.map((t, i) => (
            <li key={t.transactionId} className="c--timeline_item" style={vars({ "--i": i })}>
              <div className="b--card" style={{ padding: "var(--s20) var(--s25)" }}>
                <Flex g="15" ai="center" jc="between" fxw="wrap">
                  <Stack g="5">
                    <strong>
                      {t.articleId} <span className="b--chip b--chip--mono">版 {t.version}</span>
                    </strong>
                    <span style={{ fontSize: "var(--fz--xs)", color: "var(--text-2)" }}>
                      {formatConsensusTime(t.consensusTimestamp)}
                    </span>
                  </Stack>
                  <a
                    className="b--btn b--btn--sm"
                    href={`${HASHSCAN}/${t.transactionId}`}
                    target="_blank"
                    rel="noreferrer noopener"
                  >
                    取引を HashScan で見る ↗
                  </a>
                </Flex>
              </div>
            </li>
          ))}
        </ol>
      )}
    </Stack>
  );
}
