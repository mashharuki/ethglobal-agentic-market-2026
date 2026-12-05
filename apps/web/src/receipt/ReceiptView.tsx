import { Cluster, Heading, Lism, Stack, Text } from "lism-css/react";
import { formatUsdc, HASHSCAN, type Receipt } from "./receipt.ts";

// One screen that puts together what a purchase produced: the quoted line, the article version,
// the version's hash and HCS record, the author, the spend and the transaction (FR-014, SC-003).
// Links go to HashScan so anyone can check the transaction and the record themselves.

export function ReceiptView({ receipt }: { receipt: Receipt }) {
  return (
    <Stack
      as="section"
      aria-labelledby="receipt-title"
      g="20"
      p={["20", "30"]}
      bdrs="20"
      bgc="base"
      c="text"
      bd
      bdc="line"
    >
      <Heading id="receipt-title" level="2" fz="s" c="text-2">
        購入記録
      </Heading>
      <Text as="blockquote" fz="l" lh="1.75">
        「{receipt.quote}」
      </Text>
      <Stack g="5">
        <Text fw="bold">{receipt.title}</Text>
        <Text>
          {receipt.author} · 版 {receipt.version}
        </Text>
      </Stack>
      <Cluster g="20">
        <Text>支出 {formatUsdc(receipt.priceAtomic)} テスト USDC</Text>
        <Text c="text-2">Hedera Testnet</Text>
      </Cluster>
      <Stack g="5" fz="s">
        <Text c="text-2">版の記録（HCS）のハッシュ</Text>
        <Lism as="code">{receipt.bodySha256}</Lism>
      </Stack>
      <Text c="text-2" fz="s">
        この版は、あなたのものです。新しい版が出ても、同じ版を払わずに読み直せます。買い手のツール
        <code>redeem_article</code> に、この取引 ID（{receipt.transactionId}）を渡してください。
      </Text>
      <Cluster g="20" fz="s">
        <a
          href={`${HASHSCAN}/transaction/${receipt.transactionId}`}
          target="_blank"
          rel="noreferrer noopener"
        >
          著者への取引（HashScan）
        </a>
        <a
          href={`${HASHSCAN}/topic/${receipt.hcs.topicId}`}
          target="_blank"
          rel="noreferrer noopener"
        >
          版の記録 #{receipt.hcs.sequence}（HashScan）
        </a>
      </Cluster>
    </Stack>
  );
}
