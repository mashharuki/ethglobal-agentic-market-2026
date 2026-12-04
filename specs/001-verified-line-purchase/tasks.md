---

description: "Task list for 001-verified-line-purchase"
---

# Tasks: その一行を確かめた人に、AIが払う（提出 MVP）

**Input**: `specs/001-verified-line-purchase/` の plan.md、spec.md、research.md、data-model.md、contracts/、quickstart.md

**Tests**: constitution III で Vitest と Newman が「完了」の必須なので、テストのタスクを含める。各ストーリーでは、テストを先に書いて失敗を確かめてから実装する。

**Organization**: ユーザーストーリーごとに分ける。順番は spec の優先度（US1・US2 が P1、US3・US5 が P2、US4 が P3）。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行で進められる（別のファイルで、未完了のタスクに依存しない）
- **[Story]**: どのユーザーストーリーのためか（US1〜US5）
- **⚠️依存**：依存関係の追加・変更を含む。実行前に「何を・なぜ・どの版で」を示して承認を得る
- **⚠️公開**：公開環境（Workers・Vercel のデプロイ、ENS の記録、ERC-8004、HCS への書き込み）を変える。実行前に確認を取る
- **⚠️人**：Haruki が用意するもの

## Path Conventions

plan.md の構成どおり：`apps/{web,api,seller-mcp,buyer-mcp}/`、`packages/{openapi,shared}/`、`scripts/`、`tests/`、`docs/demo/`。

---

## Phase 1: Setup（共通の土台）

**Purpose**: 雛形を constitution と plan に合わせ、9 項目の品質ゲートを動く状態にする

- [ ] T001 各パッケージ名を `@techblog/*` に揃え、`"type": "module"` と Node 26 の `engines` を付ける：`apps/*/package.json`、`packages/*/package.json`
- [ ] T002 ⚠️依存 ルートの `package.json` に devDependencies（typescript・@biomejs/biome・knip・jscpd・vitest・tsx・newman・openapi-typescript）と、ゲートのスクリプト（`generate`・`typecheck`・`lint`・`knip`・`jscpd`・`test`・`build`・`dryrun`・`newman`・それらを順に実行する `check`）を書く：`package.json`
- [ ] T003 [P] ⚠️依存 `apps/web` から oxlint を外し、Biome に統一する（research R-01）：`apps/web/package.json`、`apps/web/.oxlintrc.json` を削除
- [ ] T004 [P] `tsconfig.base.json` を作り、各パッケージの tsconfig が継承するようにする。TypeScript 7 で `openapi-typescript`・`wrangler types`・Vitest が動くかを実測し、結果を `specs/001-verified-line-purchase/research.md` の R-02 に追記する：`tsconfig.base.json`、`apps/*/tsconfig*.json`
- [ ] T005 [P] `knip.json` を作り直す（research R-03：両 Worker、買い手の stdio、Web の main、`scripts/*.ts`、`tests/**/*.test.ts` を entry にする）：`knip.json`
- [ ] T006 [P] `.jscpd.json` の対象を `apps/`・`packages/shared/`・`scripts/` にし、生成型・ビルド出力・テストの fixture を除く：`.jscpd.json`
- [ ] T007 [P] 変数名だけを並べた `.env.example` を作る（値・受け取り先の例 `0.0.1234` は書かない）。ルートの `.gitignore` が `.env` と `.env.*` を除外し、`.env.example` は除外しないことを確かめる：`.env.example`、`.gitignore`
- [ ] T008 [P] ⚠️依存 `apps/buyer-mcp` から hono・wrangler を外し、MCP SDK・@x402/fetch・viem・zod を入れる。`tsconfig.json` の hono/jsx の設定を外す：`apps/buyer-mcp/package.json`、`apps/buyer-mcp/tsconfig.json`
- [ ] T009 [P] ⚠️依存 `apps/api` に zod・@x402/core・@x402/hono・@x402/hedera・@hiero-ledger/sdk を入れる：`apps/api/package.json`
- [ ] T010 [P] ⚠️依存 `apps/seller-mcp` に MCP SDK・agents（McpAgent）・zod を入れ、hono を外すかを決める：`apps/seller-mcp/package.json`
- [ ] T011 [P] ⚠️依存 `apps/web` に Privy・lism-css・viem を入れる：`apps/web/package.json`
- [ ] T012 GitHub Actions の CI を作る。`.nvmrc` の Node、pnpm の frozen lockfile で `pnpm check` を実行し、公開網の鍵は使わない：`.github/workflows/ci.yml`
- [ ] T013 `pnpm check` を通し、jscpd の初回の結果を見て許容値を決め、`.jscpd.json` に書く（以降は増やさない）：`.jscpd.json`

**Checkpoint**: 空の状態で 9 項目のゲートがすべて通る

---

## Phase 2: Foundational（すべてのストーリーの前提）

**⚠️ CRITICAL**: ここが終わるまでストーリーの作業に入らない

- [ ] T014 契約案を `packages/openapi/backend.yaml`・`packages/openapi/mcp.yaml` に移し、`generate` で `packages/openapi/generated/{backend,mcp}.d.ts` を作る。`exports` を `./backend`・`./mcp` にする：`packages/openapi/`
- [ ] T015 [P] Zod のスキーマ（VerificationConditions・Preview・Quote・Purchase・LocalFacts・Decision）を生成型と一致させて書く：`packages/shared/src/schemas.ts`
- [ ] T016 [P] ENS の読み取り（`resolve(name, data)` で `agent-endpoint[mcp]`・addr（coinType は BigInt）・`payment-preference`・`agent-registration`）と ERC-7930 の復号を書く：`packages/shared/src/ens.ts`、`packages/shared/src/erc7930.ts`
- [ ] T017 [P] ERC-8004 の登録簿の読み取りと、ENS との両方向の照合を書く：`packages/shared/src/erc8004.ts`
- [ ] T018 [P] Mirror Node の読み取り（EVM アドレス→口座 ID、USDC の関連付け、取引の成功・送金元・送金先・額、HCS のメッセージ）を書く：`packages/shared/src/mirror.ts`
- [ ] T019 [P] 共有部分の単体テスト（coinType が負にならない、ERC-7930 の復号、口座 ID の正規化、`consensus_timestamp` での前後比較）：`tests/unit/shared/*.test.ts`
- [ ] T020 D1 のスキーマを data-model のとおりに作る（一意制約：処理中の注文、transactionId、版、nonce）：`apps/api/migrations/0001_init.sql`
- [ ] T021 D1・R2 のバインディング、`nodejs_compat`、`compatibility_date` を設定する。`vars` に秘密を書かない：`apps/api/wrangler.jsonc`
- [ ] T022 Hono の Worker の骨組み：設定の検査、CORS（Vercel の origin と x402 のヘッダー）、ログから秘密・署名・本文を除くエラー処理：`apps/api/src/worker.ts`、`apps/api/src/config.ts`
- [ ] T023 [P] D1・R2 の読み書き：`apps/api/src/storage/d1.ts`、`apps/api/src/storage/r2.ts`
- [ ] T024 [P] テスト用のファシリテーターのスタブ（検証・精算・障害の切り替え）：`tests/integration/stub-facilitator.ts`
- [ ] T025 Postman Collection とローカルの環境、Newman の実行スクリプトの骨組み：`tests/postman/articles.postman_collection.json`、`tests/postman/local.postman_environment.json`
- [ ] T026 ローカル用の fixture（記事 2 件の版 1、HCS 参照つき）を D1・R2 に入れるスクリプト：`scripts/seed-fixture.ts`

**Checkpoint**: 共有部分と API の骨組みができ、ゲートが通る

---

## Phase 3: User Story 1 - 当てはまる記事を買い、一行を得る (Priority: P1) 🎯 MVP

**Goal**: 実行時エラー（`NoPermission`）で、ENS から解決した著者へ 0.01 テスト USDC を払い、引用・版・取引を一画面に出す

**Independent Test**: quickstart S1。着金 1 回、本文 200、引用行が本文に実在

### Tests for User Story 1

- [ ] T027 [P] [US1] 署名前の照合（contracts/ens-records.md の 1〜5）のどれかが false なら署名 0 回で止まるテスト（古い受け取り先を含む）：`tests/unit/buyer/preflight.test.ts`
- [ ] T028 [P] [US1] 402 → 署名 → 検証 → 本文のハッシュ照合 → 精算 → 200 の結合テスト。同時 2 回で送金 1 回・1 件は 409、精算直後の切断でも送金 1 回、障害時 503：`tests/integration/purchase.test.ts`
- [ ] T029 [P] [US1] Newman に未購入 402・購入後 200・障害時 503 を追加：`tests/postman/articles.postman_collection.json`
- [ ] T030 [P] [US1] 引用行が受け取った版の本文に実在するかを確かめる関数のテスト：`tests/unit/buyer/citation.test.ts`

### Implementation for User Story 1

- [ ] T031 [US1] 注文の作成と、注文に結び付いた 402 の応答（価格・資産・ネットワーク・payTo・版・ハッシュを固定）：`apps/api/src/payments/quote.ts`
- [ ] T032 [US1] 検証 → 本文準備とハッシュ照合 → 復旧情報の保存 → 精算 → 購入権の原子的な記録 → 200（research R-13）。ファシリテーター障害は 503：`apps/api/src/payments/settle.ts`
- [ ] T033 [US1] 有料ルート `GET /api/articles/{id}/versions/{version}/content` と無料検索 `GET /api/articles`：`apps/api/src/articles/routes.ts`
- [ ] T034 [P] [US1] 販売 MCP の `/mcp`（McpAgent、Durable Objects）と `get_preview`・`get_quote`。Origin・要求サイズ・頻度の検査：`apps/seller-mcp/src/worker.ts`、`apps/seller-mcp/src/tools/preview.ts`、`apps/seller-mcp/wrangler.jsonc`
- [ ] T035 [P] [US1] `resolve_seller`（共有の ens・erc8004・mirror を使う）：`apps/buyer-mcp/src/discovery/resolveSeller.ts`
- [ ] T036 [P] [US1] `.env` の ECDSA 鍵での署名。鍵をログに出さず、ECDSA 以外は署名前に対応範囲を返す（R-15）：`apps/buyer-mcp/src/wallet/signer.ts`
- [ ] T037 [US1] 署名前の照合 1〜5 と予算の確認：`apps/buyer-mcp/src/wallet/preflight.ts`
- [ ] T038 [US1] 注文ごとの支出履歴（手元のファイル、鍵とは別）：`apps/buyer-mcp/src/ledger/spend.ts`
- [ ] T039 [US1] stdio MCP サーバーと `search_articles`・`buy_article`（引用の実在確認を含む）：`apps/buyer-mcp/src/stdio.ts`、`apps/buyer-mcp/src/tools/buy.ts`
- [ ] T040 [US1] 引用・記事の版・HCS の版ハッシュ・HashScan の取引リンクを一画面に出す表示：`apps/web/src/receipt/ReceiptView.tsx`
- [ ] T041 [US1] ⚠️公開 提出用の販売者のサブネームを新しく取り、専用リゾルバーと記録（窓口・addr・payment-preference・agent-registration）を設定し、ERC-8004 の登録情報を新しい名前と窓口に更新するスクリプト。取得名と取引は README に記録：`scripts/register-seller.ts`
- [ ] T042 [US1] ⚠️公開 API と販売 MCP を Workers のテスト環境にデプロイし、秘密を Wrangler secret で設定する。公開 URL が決まってから ENS の窓口を設定する：`apps/api/wrangler.jsonc`、`apps/seller-mcp/wrangler.jsonc`
- [ ] T043 [US1] 公開網の疎通（実 ENS → 実販売 MCP → 実 402 → Hedera 着金 → 本文）。実行時間・失敗理由・CPU 時間を記録し、research R-09 に追記：`scripts/smoke-live.ts`、`docs/demo/test-log.md`

**Checkpoint**: quickstart S1 が公開環境で通る（完成の判定の一回目）

---

## Phase 4: User Story 2 - エラーが変わると見送る (Priority: P1)

**Goal**: 同じ記事・版・価格・予算で、ビルドエラーなら見送り（署名 0・支出 0）、情報不足なら一問だけ聞き返し、無料で答えられれば答える

**Independent Test**: quickstart S2・S3。5 回とも同じ結果

### Tests for User Story 2

- [ ] T044 [P] [US2] 決定的な規則のテスト：ビルドエラー → `skip`、入力 A → `answer_free` か理由付き `buy`、入力 B → `ask_one`（質問 1 つ）、同じ入力 5 回で同じ結果：`tests/unit/buyer/decision.test.ts`
- [ ] T045 [P] [US2] `ask_scope` が検証条件の項目だけを根拠に答え、未検証は `unverified` を返すテスト：`tests/unit/seller/askScope.test.ts`

### Implementation for User Story 2

- [ ] T046 [US2] LocalFacts の検証（Zod）。コードとエラーの本文は手元にだけ置く：`apps/buyer-mcp/src/decision/facts.ts`
- [ ] T047 [US2] 事実と検証条件を照合して 4 つの結果と理由を返す決定的な規則（research R-04）：`apps/buyer-mcp/src/decision/rules.ts`
- [ ] T048 [US2] `assess_article` ツール（理由・未確認事項・聞き返しの一問・購入理由を返す）：`apps/buyer-mcp/src/tools/assess.ts`
- [ ] T049 [P] [US2] 販売 MCP の `ask_scope`：`apps/seller-mcp/src/tools/askScope.ts`
- [ ] T050 [US2] Claude Code に渡す買い手の指示（事実の抜き出し方、`assess_article` → `buy_article` の順、コードを外に出さない）をリポジトリに置く：`docs/demo/buyer-prompt.md`、`.mcp.json` の例
- [ ] T051 [US2] ⚠️人 二記事の本文と検証条件（対象外にビルドエラーを含む）と、デモの入力（実行時エラー、同じ呼び出しを含むコードのビルドエラーとコンパイラ出力、入力 A・B）を用意する：`docs/demo/inputs/`

**Checkpoint**: quickstart S1・S2・S3 が通る（完成の判定の二回目まで）

---

## Phase 5: User Story 3 - 著者が投稿し、版を固定して公開する (Priority: P2)

**Goal**: ログインした著者が検証条件付きで投稿し、HCS の記録が確定してから販売可になる。編集は新しい版

**Independent Test**: quickstart S4

### Tests for User Story 3

- [ ] T052 [P] [US3] 必須項目の欠落で 422、版の不変、HCS の内容不一致で 409、所有者以外の編集で 403：`tests/integration/articles.test.ts`
- [ ] T053 [P] [US3] Newman に投稿・改版・公開停止・HCS 確認を追加：`tests/postman/articles.postman_collection.json`

### Implementation for User Story 3

- [ ] T054 [US3] Privy のトークンを Workers で検証する（JWKS）。結果を research R-11 に追記：`apps/api/src/auth/privy.ts`
- [ ] T055 [US3] 投稿・改版・公開停止（本文の UTF-8 バイト列の SHA-256、R2 に保存、D1 に `stored`）：`apps/api/src/articles/write.ts`
- [ ] T056 [US3] HCS 記録の確認（Mirror Node で topic・sequence・内容を照合して `sellable`）：`apps/api/src/articles/hcsConfirm.ts`
- [ ] T057 [US3] ⚠️公開 HCS に版を書く著者用 CLI。途中で止まったら保存した送信 ID から再開：`scripts/publish-version.ts`
- [ ] T058 [US3] 著者の受け取り口座の関連付けの確認と、足りないときの理由・再確認手順：`apps/api/src/authors/check.ts`
- [ ] T059 [P] [US3] 著者のログイン・投稿・編集・自分の記事一覧の画面：`apps/web/src/author/`
- [ ] T060 [P] [US3] 記事の一覧と詳細（プレビュー、検証条件、価格、版）の画面：`apps/web/src/articles/`

**Checkpoint**: 手作業なしで記事を投稿・公開でき、S1・S2 をその記事で回せる

---

## Phase 6: User Story 5 - 審査員が名前から確かめる（ライブデモ） (Priority: P2)

**Goal**: ログインなしで ENS 名から窓口・受け取り先・資産・身元の一致を見られ、販売エージェントに質問でき、著者が EAC で自分の記録を直せる

**Independent Test**: quickstart S6。クリーンなブラウザで 3 分以内

### Tests for User Story 5

- [ ] T061 [P] [US5] 名前の解決の表示に必要な値がそろわないとき（記録の欠落）に、欠けた記録を示すテスト：`tests/unit/web/resolve.test.ts`
- [ ] T062 [P] [US5] 公開取引の一覧に本文・署名が含まれないテスト：`tests/integration/transactions.test.ts`

### Implementation for User Story 5

- [ ] T063 [US5] 名前の解決ページ（窓口・受け取り先・資産・身元の両方向・財布の一致をその場で表示）：`apps/web/src/resolve/ResolvePage.tsx`
- [ ] T064 [US5] 販売エージェントへの質問（ブラウザから `/mcp` の `ask_scope`）：`apps/web/src/resolve/AskSeller.tsx`
- [ ] T065 [US5] 公開取引の一覧 `GET /api/transactions` と画面：`apps/api/src/transactions/list.ts`、`apps/web/src/receipt/PublicTransactions.tsx`
- [ ] T066 [US5] ⚠️公開 EAC で著者に窓口と価格の記録だけの書き込み権を渡すスクリプト。別の著者・受け取り先の変更が拒否されることも確かめる：`scripts/grant-eac.ts`
- [ ] T067 [US5] ⚠️公開 Web を Vercel にデプロイし、環境変数を設定。API の CORS に本番の origin を足す：`apps/web/`、`apps/api/src/worker.ts`
- [ ] T068 [US5] クリーンなブラウザで S6 を通し、かかった時間を記録：`docs/demo/test-log.md`

**Checkpoint**: ENS の賞の必須条件（ライブデモのリンク、値の決め打ちなし）を満たす

---

## Phase 7: User Story 4 - 一度買った版を払わずに読み直す (Priority: P3)

**Goal**: 購入の証明（取引＋本人の署名＋一度きりの nonce）で、同じ版を払わずに受け取る

**Independent Test**: quickstart S5

### Tests for User Story 4

- [ ] T069 [P] [US4] 本人 200、別の鍵 403、期限切れ 401、記録なし 404、未購入 402、nonce の再利用 409、版 2 公開後も版 1：`tests/integration/redeem.test.ts`、`tests/postman/articles.postman_collection.json`

### Implementation for User Story 4

- [ ] T070 [US4] nonce の発行と読み直し（Mirror Node で成功・資産・送金元・送金先・額を照合し、nonce を一度だけ消費）：`apps/api/src/receipts/challenge.ts`、`apps/api/src/receipts/redeem.ts`
- [ ] T071 [US4] 買い手の `redeem_article`：`apps/buyer-mcp/src/tools/redeem.ts`
- [ ] T072 [P] [US4] 購入者の版別の閲覧画面：`apps/web/src/receipt/VersionHistory.tsx`

**Checkpoint**: quickstart S5 が通る

---

## Phase 8: Polish・提出（D1〜D5）

- [ ] T073 [P] README：何を作ったか、構成図、セットアップ、環境変数の一覧（値なし）、ENS の記録のキーと値、使ったコントラクト・トピック、取引のリンク、HCS を選んだ理由（正本 U9）、chain 296 の表し方と他アプリとの互換性が未確認なこと（U8）、新規実装と再利用（事前検証・devcon8-workshop の参照コミット）の境界、AI ツールの利用箇所：`README.md`
- [ ] T074 [P] 公開網の疎通を手動で回すワークフロー：`.github/workflows/smoke-live.yml`
- [ ] T075 [P] `AGENTS.md` の古い記述（`.specify/` と constitution が未作成、コマンドが未確認）を、確かめた事実で更新する：`AGENTS.md`
- [ ] T076 quickstart の G と S1〜S7 を通しで実行し、SHA・デプロイ URL・記事版・取引 ID・HCS 参照を記録：`docs/demo/test-log.md`
- [ ] T077 [P] ⚠️人 一枚図・D1 と D2 の収録台本・スライド（D3）の素材：`docs/demo/`
- [ ] T078 [P] 提出フォームの文面の下書き（D5）：`docs/demo/submission.md`
- [ ] T079 録画前の再確認（公開リンク、ログインなしの操作、残高、Blocky402 の応答）：`docs/demo/test-log.md`

---

## Dependencies & Execution Order

### Phase の依存

- Phase 1 → Phase 2 → ストーリー。Phase 1・2 が終わるまでストーリーに入らない
- US1（Phase 3）は US2・US3・US5・US4 の前提（注文・402・解決・署名を共有する）
- US2 は US1 の `buy_article` と販売 MCP を使う
- US3 は US1 と独立に進められる（US1 は fixture の記事で動く）。ただし T051 の本文は US3 で投稿し直せる
- US5 は US1 の解決（T035）と販売 MCP（T034）を使う
- US4 は US1 の購入権（T032）を使う
- Phase 8 はすべての後。T073・T075・T078 は途中から並行で書き始めてよい

### 実装計画の日程との対応

| 日 | 内容 |
|---|---|
| 12/4 | Phase 1・2、US1（実装計画の手順 1：公開環境で一記事を買う） |
| 12/4〜5 | US3・US4（手順 2：投稿・版の公開・再取得） |
| 12/5 | US2・US5（手順 3：購入理由と販売エージェント、EAC） |
| 12/6 | Phase 8（手順 4：比較と提出）。内部提出 23:00 JST |

### Within Each User Story

- テストを先に書き、失敗を確かめてから実装する
- 共有（packages/shared）→ API → MCP → Web の順
- 各 Checkpoint で `pnpm check`（9 項目）を通す。通らなければ「完了」にしない（constitution III）

## Parallel Example: User Story 1

```text
# テストを並行で書く
T027 tests/unit/buyer/preflight.test.ts
T028 tests/integration/purchase.test.ts
T029 tests/postman/articles.postman_collection.json
T030 tests/unit/buyer/citation.test.ts

# 別アプリの実装を並行で
T034 apps/seller-mcp（get_preview・get_quote）
T035 apps/buyer-mcp/src/discovery/resolveSeller.ts
T036 apps/buyer-mcp/src/wallet/signer.ts
```

## Implementation Strategy

### MVP First（US1 → US2）

1. Phase 1・2 を終える
2. US1 で公開環境の一回目の実演（S1）を通す → 止めて確かめる
3. US2 で二回目の実演（S2・S3）を通す → **完成の判定を満たす**

### 遅れたときに削る順番（constitution VI）

1. 追加の記事 2. 演出 3. ブラウザ内の新規決済。
削らないもの：公開ライブデモ（US5 の T063・T067）、実際の送金（T043）、見送り（US2）、投稿と版別の再取得（US3・US4）、動画の収録時間。
守るものを削らないと間に合わない場合は、その時点で止めて相談する。

## Notes

- タスクごと、または論理的なまとまりごとにコミットする（巨大な単一コミットにしない）
- 事前検証（45・59）と devcon8-workshop のコードはコピーしない。手順・数字・落とし穴だけを参考にする
- 口座・agentId・名前の値はコードに書かない。ENS から引く
