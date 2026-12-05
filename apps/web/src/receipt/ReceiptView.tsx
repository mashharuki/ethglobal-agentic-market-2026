import { Cluster, Flex, Stack, Text } from "lism-css/react";
import { Avatar } from "../ui/parts.tsx";
import { formatUsdc, HASHSCAN, type Receipt } from "./receipt.ts";

// One screen that puts together what a purchase produced: the quoted line, the article version,
// the version's hash and HCS record, the author, the spend and the transaction (FR-014, SC-003).
// Links go to HashScan so anyone can check the transaction and the record themselves.

export function ReceiptView({ receipt }: { receipt: Receipt }) {
  return (
    <section className="c--ticket" aria-labelledby="receipt-title">
      <div className="c--ticket_top">
        <Stack g="25">
          <Flex g="15" ai="center" jc="between">
            <h2 id="receipt-title" style={{ fontSize: "var(--fz--m)", opacity: 0.85 }}>
              購入記録
            </h2>
            <span className="c--stamp" aria-hidden="true">
              ✓
            </span>
          </Flex>
          <blockquote className="c--ticket_quote">{receipt.quote}</blockquote>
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
            <span className="b--chip b--chip--mono">版 {receipt.version}</span>
          </Flex>
        </Stack>
        <Cluster g="15">
          <span className="c--price">{formatUsdc(receipt.priceAtomic)} USDC</span>
          <span className="b--chip b--chip--gold">Hedera Testnet</span>
        </Cluster>
        <Stack g="5" fz="s">
          <Text c="text-2">版の記録（HCS）のハッシュ</Text>
          <code>{receipt.bodySha256}</code>
        </Stack>
        <div className="c--notice c--notice--soft">
          この版は、あなたのものです。新しい版が出ても、同じ版を払わずに読み直せます。買い手のツール
          <code>redeem_article</code> に、この取引 ID（<code>{receipt.transactionId}</code>
          ）を渡してください。
        </div>
        <Cluster g="15">
          <a
            className="b--btn b--btn--primary"
            href={`${HASHSCAN}/transaction/${receipt.transactionId}`}
            target="_blank"
            rel="noreferrer noopener"
          >
            著者への取引を見る ↗
          </a>
          <a
            className="b--btn"
            href={`${HASHSCAN}/topic/${receipt.hcs.topicId}`}
            target="_blank"
            rel="noreferrer noopener"
          >
            版の記録 #{receipt.hcs.sequence} ↗
          </a>
        </Cluster>
      </Stack>
    </section>
  );
}
