import { Flex, Stack } from "lism-css/react";
import { useEffect, useState } from "react";
import { config } from "../config.ts";
import { useI18n } from "../i18n/I18n.tsx";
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
const formatConsensusTime = (consensusTimestamp: string, locale: string): string =>
  new Date(Number(consensusTimestamp.split(".")[0]) * 1000).toLocaleString(locale);

export function PublicTransactions() {
  const { t, dateLocale } = useI18n();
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
        <h2 id="tx-title">{t("tx.title")}</h2>
        <span className="b--chip b--chip--gold">{t("tx.chip")}</span>
      </div>
      {state.kind === "loading" && <div className="c--skeleton" />}
      {state.kind === "error" && (
        <div className="c--empty">{t("tx.error", { url: config.apiBaseUrl })}</div>
      )}
      {state.kind === "done" && state.list.length === 0 && (
        <div className="c--empty">{t("tx.empty")}</div>
      )}
      {state.kind === "done" && state.list.length > 0 && (
        <ol className="c--timeline">
          {state.list.map((tx, i) => (
            <li key={tx.transactionId} className="c--timeline_item" style={vars({ "--i": i })}>
              <div className="b--card" style={{ padding: "var(--s20) var(--s25)" }}>
                <Flex g="15" ai="center" jc="between" fxw="wrap">
                  <Stack g="5">
                    <strong>
                      {tx.articleId}{" "}
                      <span className="b--chip b--chip--mono">
                        {t("common.version", { v: tx.version })}
                      </span>
                    </strong>
                    <span style={{ fontSize: "var(--fz--xs)", color: "var(--text-2)" }}>
                      {formatConsensusTime(tx.consensusTimestamp, dateLocale)}
                    </span>
                  </Stack>
                  <a
                    className="b--btn b--btn--sm"
                    href={`${HASHSCAN}/${tx.transactionId}`}
                    target="_blank"
                    rel="noreferrer noopener"
                  >
                    {t("tx.open")}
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
