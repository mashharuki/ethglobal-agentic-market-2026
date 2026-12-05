import { Stack } from "lism-css/react";
import { useEffect, useRef, useState } from "react";
import { config } from "../config.ts";
import { useI18n } from "../i18n/I18n.tsx";
import { ArticleTitle } from "../ui/parts.tsx";
import { formatUsdc } from "./receipt.ts";

// Past product purchases, for the live demo (FR-023): when, which article version, and the
// transaction to open on HashScan. The API never sends the body, the buyer, a key or a signature.

interface PublicTransaction {
  articleId: string;
  title?: string;
  sellerEnsName?: string;
  priceAtomic?: string;
  version: number;
  transactionId: string;
  consensusTimestamp: string;
}

const HASHSCAN = "https://hashscan.io/testnet/transaction";

/** `1796434543.608163030` -> a local date and time. */
const formatConsensusTime = (consensusTimestamp: string, locale: string): string =>
  new Date(Number(consensusTimestamp.split(".")[0]) * 1000).toLocaleString(locale);

export function PublicTransactions() {
  const disclosure = useRef<HTMLDetailsElement>(null);
  const { t, dateLocale } = useI18n();
  const [state, setState] = useState<
    { kind: "loading" } | { kind: "done"; list: PublicTransaction[] } | { kind: "error" }
  >({ kind: "loading" });

  useEffect(() => {
    if (window.location.hash === "#transactions" && disclosure.current) {
      disclosure.current.open = true;
      disclosure.current.scrollIntoView();
    }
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
    <details ref={disclosure} className="c--transactionHistory">
      <summary>
        <h2 id="tx-title">{t("tx.title")}</h2>
      </summary>
      <Stack g="30" id="transactions">
        {state.kind === "loading" && <div className="c--skeleton" />}
        {state.kind === "error" && (
          <div className="c--empty">{t("tx.error", { url: config.apiBaseUrl })}</div>
        )}
        {state.kind === "done" && state.list.length === 0 && (
          <div className="c--empty">{t("tx.empty")}</div>
        )}
        {state.kind === "done" && state.list.length > 0 && (
          <ol className="c--ledger">
            {state.list.map((tx) => (
              <li key={tx.transactionId}>
                <div>
                  <time dateTime={new Date(Number(tx.consensusTimestamp) * 1000).toISOString()}>
                    {formatConsensusTime(tx.consensusTimestamp, dateLocale)}
                  </time>
                  <strong>
                    <ArticleTitle title={tx.title ?? tx.articleId} />
                  </strong>
                  <span>
                    {[tx.sellerEnsName, t("common.version", { v: tx.version })]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </div>
                <div className="c--ledger_amount">
                  <strong>
                    {tx.priceAtomic !== undefined
                      ? formatUsdc(tx.priceAtomic) + " USDC"
                      : t("tx.unknown")}
                  </strong>
                  <a
                    href={`${HASHSCAN}/${tx.transactionId}`}
                    target="_blank"
                    rel="noreferrer noopener"
                  >
                    HashScan ↗
                  </a>
                </div>
              </li>
            ))}
          </ol>
        )}
      </Stack>
    </details>
  );
}
