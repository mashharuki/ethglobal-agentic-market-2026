import { Cluster, Flex, Stack, Text } from "lism-css/react";
import { useI18n } from "../i18n/I18n.tsx";
import { Avatar } from "../ui/parts.tsx";
import { formatUsdc, HASHSCAN, type Receipt } from "./receipt.ts";

// One screen that puts together what a purchase produced: the quoted line, the article version,
// the version's hash and HCS record, the author, the spend and the transaction (FR-014, SC-003).
// Links go to HashScan so anyone can check the transaction and the record themselves.

export function ReceiptView({ receipt }: { receipt: Receipt }) {
  const { t, rich } = useI18n();
  return (
    <section className="c--ticket" aria-labelledby="receipt-title">
      <div className="c--ticket_top">
        <Stack g="25">
          <Flex g="15" ai="center" jc="between">
            <h2 id="receipt-title" style={{ fontSize: "var(--fz--m)", opacity: 0.85 }}>
              {t("rcpt.title")}
            </h2>
            <span className="c--stamp" aria-hidden="true">
              ✓
            </span>
          </Flex>
          {receipt.quote && <blockquote className="c--ticket_quote">{receipt.quote}</blockquote>}
        </Stack>
      </div>
      <div className="c--ticket_cut" />
      <Stack g="25" p="35">
        <Stack g="10">
          <Text fw="bold" fz="l">
            {receipt.title}
          </Text>
          <Flex g="10" ai="center">
            <Avatar name={receipt.author} />
            <Text c="text-2">{receipt.author}</Text>
            <span className="b--chip b--chip--mono">
              {t("common.version", { v: receipt.version })}
            </span>
          </Flex>
        </Stack>
        <Cluster g="15">
          <span className="c--price">{formatUsdc(receipt.priceAtomic)} USDC</span>
          <span className="b--chip b--chip--gold">Hedera Testnet</span>
        </Cluster>
        <Stack g="5" fz="s">
          <Text c="text-2">{t("rcpt.hash")}</Text>
          <code>{receipt.bodySha256}</code>
        </Stack>
        <div className="c--notice c--notice--soft">
          {rich("rcpt.note", { id: receipt.transactionId })}
        </div>
        <Cluster g="15">
          <a
            className="b--btn b--btn--primary"
            href={`${HASHSCAN}/transaction/${receipt.transactionId}`}
            target="_blank"
            rel="noreferrer noopener"
          >
            {t("rcpt.tx")}
          </a>
          <a
            className="b--btn"
            href={`${HASHSCAN}/topic/${receipt.hcs.topicId}`}
            target="_blank"
            rel="noreferrer noopener"
          >
            {t("rcpt.record", { n: receipt.hcs.sequence })}
          </a>
        </Cluster>
      </Stack>
    </section>
  );
}
