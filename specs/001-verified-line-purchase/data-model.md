# Data Model: その一行を確かめた人に、AIが払う（提出 MVP）

保存先：**D1**＝サーバーの台帳、**R2**＝非公開の本文、**ENS**＝Sepolia の記録、**HCS**＝Hedera の版の記録、
**手元**＝買い手の PC。金額は最小単位の整数（テスト USDC は 6 桁。0.01 = `10000`）。

## Author（著者）— D1

| 項目 | 型 | 規則 |
|---|---|---|
| id | string | Privy のユーザー ID |
| sellerEnsName | string | 販売エージェントのサブネーム。正規化済み |
| payToAccountId | string | Hedera の口座 ID（`0.0.n`）。ENS から解決した値のキャッシュで、正は ENS |
| usdcAssociated | boolean | 最後に Mirror Node で確かめた結果と時刻 |

## Article（記事）— D1

| 項目 | 型 | 規則 |
|---|---|---|
| id | string | |
| authorId | → Author | 著者だけが編集・公開停止できる |
| status | `draft` \| `published` \| `unlisted` | `unlisted` は一覧から外すだけで、購入済みの版は残す |

## ArticleVersion（不変の版）— D1＋R2＋HCS

| 項目 | 型 | 規則 |
|---|---|---|
| articleId, version | string, int | 組で一意。版は 1 から増えるだけ |
| preview | VerificationConditions | 公開情報 |
| priceAtomic | string（整数） | 版ごとに固定 |
| bodySha256 | hex | 本文の UTF-8 バイト列の SHA-256 |
| bodyR2Key | string | R2 の非公開キー |
| hcs | { topicId, sequence, consensusTimestamp } \| null | null の間は販売不可 |
| state | `stored` → `hcs_pending` → `sellable` | `hcs_pending` から再開できる（送信 ID を保存） |

### VerificationConditions（検証条件）

必須：`sdk`、`sdkVersion`、`environment`、`operation`（メソッドと引数の形）、`evidenceKinds[]`、
`exclusions[]`（対象外。例：ビルドエラー）、`price`。欠ければ公開を拒否（FR-002）。

## Order（注文）— D1

| 項目 | 型 | 規則 |
|---|---|---|
| id | string | |
| buyerAccountId | string | Hedera の口座 ID |
| articleId, version, bodySha256 | | 署名の前に固定 |
| priceAtomic, asset, network, payTo | | 署名の前に固定。どれかが変われば見積もりを取り直す |
| state | `quoted` → `verified` → `settling` → `settled` \| `failed` | `settling` の前に復旧用の照合情報を保存 |
| transactionId | string \| null | 一意制約 |

一意制約：(buyerAccountId, articleId, version) で処理中の注文は 1 件。transactionId は全体で一意。

## Entitlement（購入権）— D1

(buyerAccountId, articleId, version) → transactionId, buyerPublicKey, createdAt。注文の `settled` と同じ処理で原子的に作る。

## RedeemChallenge（読み直しの nonce）— D1

| 項目 | 規則 |
|---|---|
| nonce | サーバーが発行。記事版・origin・期限を含めて署名させる |
| expiresAt | 期限切れは 401 |
| consumedAt | 一度だけ消費。2 回目は拒否 |

拒否の区別：別の鍵 403、期限切れ 401、記録なし 404、未購入 402、再送 409（契約は contracts/backend.yaml）。

## SellerRecords（販売エージェントの名前の記録）— ENS

キーと値の形は [contracts/ens-records.md](./contracts/ens-records.md)。値はコードに書かず、毎回解決する。

## BuyerDecision（判断記録）— 手元

| 項目 | 規則 |
|---|---|
| facts | LLM が抜き出した事実（エラーの種類・メソッド・引数・SDK と版・添付の有無）。コードとエラーの本文は保存するが外に出さない |
| candidates | 比べたプレビュー（記事版と価格） |
| outcome | `answer_free` \| `ask_one` \| `buy` \| `skip` |
| reasons | 照合した検証条件の項目名と結果 |
| question | `ask_one` のときの一問 |
| spend | 注文 ID・金額・取引 ID（`buy` のときだけ） |

規則：同じ facts と candidates からは同じ outcome と reasons（R-04）。
