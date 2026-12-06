# 実装計画：著者による HCS 記録

締切に合わせ、**21:00 JST までに公開環境で 1 本が「販売中」にならなければ打ち切り**、今夜は運営 CLI での記録に戻す。作業は `feat/author-hcs-anchor` ブランチで行う。

## 現状

| 部品 | 現状 | この計画での扱い |
|---|---|---|
| HCS トピック `0.0.11737434` | 送信鍵＝運営の鍵（`publish-version.ts --create-topic` の `setSubmitKey`） | 著者は書けない。送信鍵のない新トピックを作る |
| `POST /api/articles/:id/versions/:v/hcs` | 著者のセッションでも呼べる（本人の記事のみ）。Mirror Node で読み戻し、記録のハッシュと保存本文を照合 | そのまま使い、記録した口座の確認を足す |
| ブラウザの Hedera 取引 | `apps/web/src/purchase/activate.ts` が取引を組み、Privy の `secp256k1_sign` で keccak256 に署名して送信 | 同じ形で `TopicMessageSubmitTransaction` を作る |
| 著者の Hedera 口座 | D1 `authors.pay_to_account_id`。初回登録で HBAR 補助あり | 記録の手数料をこの口座が払う |
| `getHcsMessage`（shared） | `payer_account_id` を読んでいない | 読むようにする |
| 記録の文面 | `encodeVersionRecord`（`packages/shared/src/hcs-record.ts`） | ブラウザでも同じ関数を使う |

## 手順

### 0. 運営の準備（公開ネットワーク。人が実行）

1. `scripts/publish-version.ts --create-topic` に `--open` を足す（`setSubmitKey` を省く）。`--open --execute` で新トピックを作る。
2. `apps/api/wrangler.jsonc` の `HCS_TOPIC_ID` と、手元の `.env` の `HCS_TOPIC_ID` を新トピックにする。
3. API をデプロイ（`cd apps/api && pnpm exec wrangler deploy --minify`）。Web は `main` への push で Vercel に反映。

販売中の版は、保存済みの `hcs_topic_id`・`hcs_sequence` で照合されるので、トピックの切り替えの影響を受けない（確認 API の `wrong_topic` は、これから確認する版にだけ効く）。

### 1. shared：記録した口座を返す

- `packages/shared/src/mirror.ts`：`hcsMessageSchema` に `payer_account_id: z.string()` を足し、`HcsMessage.payerAccountId` を返す。
- `tests/unit/shared/mirror.test.ts` に読み取りのテストを足す。

### 2. API：著者本人の記録だけを認める

- `apps/api/src/articles/hcsConfirm.ts`：`operator !== true` のとき、`message.payerAccountId !== seller.payToAccountId` なら `{ kind: "mismatch", reason: "not_author" }`。
- `ConfirmMismatch` に `"not_author"` を足す。
- `tests/integration/hcs-confirm.test.ts`：他人の口座の記録は 409 `not_author`、著者の口座なら販売可、運営は従来どおり、の 3 件を足す。

### 3. API：保存の応答に記録に要る値を返す

- `POST /api/articles`・`PUT /api/articles/:id` の応答に `articleId`・`version`・`bodySha256`・`hcsTopicId` を足す。
- `GET /api/me/articles` の各版にも `bodySha256` と `hcsTopicId` を返す（「販売を開始」ボタン用）。
- `packages/openapi/backend.yaml` を更新し、`pnpm generate` で型を再生成してコミットする。

### 4. Web：ブラウザで記録して確認する

新規 `apps/web/src/author/anchor.ts`：

1. `inspectBuyerAccount` で著者口座の公開鍵を取る。無ければ `recoverWalletPublicKey` で復元（`PayeeSetup` と同じ）。
2. `TopicMessageSubmitTransaction`（`topicId`、`message = encodeVersionRecord({ articleId, version, bodySha256 })`）を、支払い口座＝著者口座で `freezeWith`。
3. `signWith(publicKey, msg => toHederaSignature(await signHash(keccak256(msg))))`、`execute`、`getReceipt` で `topicSequenceNumber` を得る。
4. `POST .../hcs { topicId, sequence }`。409 `message_not_found` と 503 の間は 2 秒おきに最大 30 秒再試行。

### 5. Web：画面

- `AuthorPage.tsx` の `submit`：保存に成功したら 4 を続けて呼ぶ。表示は「保存 → 記録中 → 販売中」。記録だけ失敗した場合は「販売準備中」のまま、理由を出す。
- 「販売準備中」（`stored`・`hcs_pending`）の版に「販売を開始」ボタン。押すと 4 を実行する。
- `i18n/en.ts`・`ja.ts` に文言を足す（記録中、販売を開始、HBAR 不足、記録の失敗）。

### 6. 文書と記録

- README（英日）、`docs/technical-details*.md`、`docs/quickstart*.md`：販売開始は著者が自分のウォレットで HCS に記録する、に書き換え。
- `docs/demo/submission.md`・`submission-ja.md` §9：運営スクリプトの記述を削る。
- `docs/demo/test-log.md`：公開環境で記録した版、HCS のトピックと番号、記録した口座を残す。

## 完了の条件

- `pnpm check` が通る。
- 公開環境で、予備記事 1 本を著者画面の「販売を開始」から販売中にし、HashScan でトピックの記録の支払い口座が著者口座であることを確認する。

## 落とし穴

- 著者口座の HBAR 不足。初回補助で 5 HBAR まで入る。不足時は画面で faucet を案内する。
- 新トピックの設定漏れ（API の `HCS_TOPIC_ID` と CLI の `.env`）。
- 送信鍵のないトピックは誰でも書ける。販売可の判断は「著者の口座が送った記録」かつ「保存本文のハッシュと一致」に限るので、他人の記録は効かない。
