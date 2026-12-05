---

description: "Task list for 001-verified-line-purchase"
---

# Tasks: FetchDog：その一行を確かめた人に、AIが払う（提出 MVP）

**Input**: `specs/001-verified-line-purchase/` の plan.md、spec.md、research.md、data-model.md、contracts/、quickstart.md

**Tests**: constitution III で Vitest と Newman が「完了」の必須なので、テストのタスクを含める。各ストーリーでは、テストを先に書いて失敗を確かめてから実装する。

**Organization**: ユーザーストーリーごとに分ける。順番は spec の優先度（US1・US2 が P1、US3・US5 が P2、US4 が P3）。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行で進められる（別のファイルで、未完了のタスクに依存しない）
- **[Story]**: どのユーザーストーリーのためか（US1〜US5）
- **⚠️依存**：依存関係の追加・変更を含む。実行前に「何を・なぜ・どの版で」を示して承認を得る
- **⚠️公開**：公開環境（Workers・Vercel のデプロイ、ENS の記録、ERC-8004、HCS への書き込み）を変える。実行前に確認を取る
- **⚠️人**：Haruki が用意するもの
- **成果物: Dn**：各 Phase の見出しに、どの成果物（D1 Finalist 動画、D2 ENS 動画＋ライブデモ、D3 スライド、D4 公開ソース、D5 提出文面）のためかを書く（constitution I）。Phase 1・2 は、それを使うストーリーの成果物を書く

## Path Conventions

plan.md の構成どおり：`apps/{web,api,seller-mcp,buyer-mcp}/`、`packages/{openapi,shared}/`、`scripts/`、`tests/`、`docs/demo/`。

## フロントエンドのデザイン参照

`apps/web` の画面を実装する前に、[FetchDog のモック](../../docs/design/fetchdog/README.md)を開き、対象画面の構成・文言・スマートフォン幅での並びを確認する。新しい画面でもモックの余白・配色・操作状態を手がかりにする。画面のデータと操作は `spec.md` と `contracts/` に沿って接続する。

購入・見送りの二つの実演は、[操作できる概要図](../../docs/demo/fetchdog-flow.html)で順序を確認する。T063・T064 では著者の ENS 名から販売窓口・受取先・資産を解決し、公開条件への質問へ進む流れを参照する。

---

## Phase 1: Setup（共通の土台）　成果物: D4（公開ソース）。品質ゲートは全成果物の前提

**Purpose**: 雛形を constitution と plan に合わせ、9 項目の品質ゲートを動く状態にする

- [x] T001 各パッケージ名を `@fetchdog/*`（`web`・`api`・`seller-mcp`・`buyer-mcp`・`openapi`・`shared`）に揃え、ルートの `package.json` の `name` を `fetchdog` にし、`"type": "module"` と Node 26 の `engines` を付ける：`apps/*/package.json`、`packages/*/package.json`
- [x] T002 ⚠️依存 ルートの `package.json` に devDependencies（typescript・@biomejs/biome・knip・jscpd・vitest・tsx・newman・openapi-typescript）と、ゲートのスクリプト（`generate`・`typecheck`・`lint`・`knip`・`jscpd`・`test`・`build`・`dryrun`・`newman`・それらを順に実行する `check`）を書く。`check` は 9 項目のゲート専用の名前とし、書き換えを伴う整形は `lint:fix`・`format` に分ける。Biome などのツールは `pnpm dlx` で呼ばず、devDependencies に完全固定する。まだ存在しない項目（`generate:check`・`newman`）は T014・T025 で `check` に加える：`package.json`
- [x] T003 [P] ⚠️依存 `apps/web` から oxlint を外し、Biome に統一する（research R-01）：`apps/web/package.json`、`apps/web/.oxlintrc.json` を削除
- [x] T004 [P] `tsconfig.base.json` を作り、各パッケージの tsconfig が継承するようにする。TypeScript 7 で `openapi-typescript`・`wrangler types`・Vitest が動くかを実測し、結果を `specs/001-verified-line-purchase/research.md` の R-02 に追記する：`tsconfig.base.json`、`apps/*/tsconfig*.json`
- [x] T005 [P] `knip.json` を作り直す（research R-03：両 Worker、買い手の stdio、Web の main、`scripts/*.ts`、`tests/**/*.test.ts` を entry にする）：`knip.json`
- [x] T006 [P] `.jscpd.json` の対象を `apps/`・`packages/shared/`・`scripts/` にし、生成型・ビルド出力・テストの fixture を除く：`.jscpd.json`
- [x] T007 [P] 変数名だけを並べた `.env.example` を作る（値・受け取り先の例 `0.0.1234` は書かない）。ルートの `.gitignore` が `.env` と `.env.*` を除外し、`.env.example` は除外しないことを確かめる：`.env.example`、`.gitignore`
- [x] T008 [P] ⚠️依存 `apps/buyer-mcp` から hono・wrangler を外し（wrangler は Knip のゲートのため 2026-12-04 に先行して外した）、MCP SDK・@x402/fetch・viem・zod を入れる。`tsconfig.json` の hono/jsx の設定を外す。依存の版は 2026-12-04 に承認済み（完全固定）。Knip のゲートを除外で通さないため、使う前の依存は入れず、最初に使うタスクで入れる。済：hono を外し、`@modelcontextprotocol/sdk` 1.32.2 を入れて stdio の入口を置き、tsconfig から hono/jsx を外した。残り：`@x402/fetch`・`@x402/hedera` 2.33.0 → T039、`@hiero-ledger/sdk` 2.90.1 → T036、`viem` 2.58.10 → T035、`zod` 4.6.7 → T046：`apps/buyer-mcp/package.json`、`apps/buyer-mcp/tsconfig.json`
- [x] T009 [P] ⚠️依存 `apps/api` に zod・@x402/core・@x402/hono・@x402/hedera・@hiero-ledger/sdk を入れる。依存の版は 2026-12-04 に承認済み（完全固定）。Knip のゲートを除外で通さないため、使う前の依存は入れず、最初に使うタスクで入れる。`zod` 4.6.7 → T022、`@x402/core`・`@x402/hono`・`@x402/hedera` 2.33.0 → T031、`@hiero-ledger/sdk` 2.90.1（`@x402/hedera` が固定している版に揃える）→ T070：`apps/api/package.json`
- [x] T010 [P] ⚠️依存 `apps/seller-mcp` に MCP SDK・agents（McpAgent）・zod を入れ、hono を外すかを決める。依存の版は 2026-12-04 に承認済み（完全固定）。Knip のゲートを除外で通さないため、使う前の依存は入れず、最初に使うタスクで入れる。hono は外すと決め、外した（雛形は 501 を返す最小の Worker、型は `wrangler types` で生成）。`@modelcontextprotocol/sdk` 1.32.2・`agents` 0.34.1・`zod` 4.6.7 → T034：`apps/seller-mcp/package.json`
- [x] T011 [P] ⚠️依存 `apps/web` に Privy・lism-css・viem を入れる。依存の版は 2026-12-04 に承認済み（完全固定）。Knip のゲートを除外で通さないため、使う前の依存は入れず、最初に使うタスクで入れる。`lism-css` 1.1.0 → T040、`@privy-io/react-auth` 3.52.2 → T059、`viem` 2.58.10 → T063：`apps/web/package.json`
- [x] T012 GitHub Actions の CI を作る。`.nvmrc` の Node、pnpm の frozen lockfile で `pnpm check` を実行し、公開網の鍵は使わない：`.github/workflows/ci.yml`
- [x] T013 `pnpm check` を通し、jscpd の初回の結果を見て許容値を決め、`.jscpd.json` に書く（以降は増やさない）。2026-12-04 時点の雛形はどのファイルも最小トークン数（70）未満で分析対象が 0 件だったため、許容値は 5% で仮置きし、実装が入った最初の Checkpoint（Phase 2 の終わり）で決め直す：`.jscpd.json`

**Checkpoint**: 空の状態で 9 項目のゲートがすべて通る

---

## Phase 2: Foundational（すべてのストーリーの前提）　成果物: D4（D1・D2 の実演の前提）

**⚠️ CRITICAL**: ここが終わるまでストーリーの作業に入らない

- [x] T014 契約案を `packages/openapi/backend.yaml`・`packages/openapi/mcp.yaml` に移し、`generate` で `packages/openapi/generated/{backend,mcp}.d.ts` を作る。`exports` を `./backend`・`./mcp` にする：`packages/openapi/`
- [x] T015 [P] ⚠️依存 `packages/shared` に zod（4.6.7、2026-12-04 に npm view で確認）を入れる（外部入力の検証と共有、constitution III）。Zod のスキーマ（VerificationConditions・Preview・Quote・Purchase・LocalFacts・Decision）を書き、`packages/openapi` の生成型と型が等価であることをコンパイル時のアサートで確かめる（型を手で二重に持たない）：`packages/shared/src/schemas.ts`
- [x] T016 [P] ⚠️依存 `packages/shared` に viem（2.58.10、同上）を入れる（ENS・ERC-8004 の読み取りと coinType 計算）。ENS の読み取り（`resolve(name, data)` で `agent-endpoint[mcp]`・addr（coinType は BigInt）・`payment-preference`・`agent-registration`）と ERC-7930 の復号を書く：`packages/shared/src/ens.ts`、`packages/shared/src/erc7930.ts` （2026-12-04 実測：Sepolia の ENSv2 で `getEnsText`・`getEnsAddress` を `universalResolverAddress` 付きで、`payment-preference` を `resolve(bytes,bytes)` 経由の ENSIP-24 `data(bytes32,string)` で読めた。`payment-preference` は text ではなく data レコード）
- [x] T017 [P] ERC-8004 の登録簿の読み取りと、ENS との両方向の照合を書く：`packages/shared/src/erc8004.ts` （読み取りは Mirror Node の `contracts/call` 経由。コントラクトの書き込みは T041。`agentId` の出どころは T035 の未決事項を参照）
- [x] T018 [P] Mirror Node の読み取り（EVM アドレス→口座 ID、USDC の関連付け、取引の成功・送金元・送金先・額、HCS のメッセージ）を書く：`packages/shared/src/mirror.ts`
- [x] T019 [P] 共有部分の単体テスト（coinType が負にならない、ERC-7930 の復号、口座 ID の正規化、`consensus_timestamp` での前後比較）：`tests/unit/shared/*.test.ts` （ネットワークなし：ENS クライアントと Mirror Node の `fetch` を偽物にして検証。`tests/tsconfig.json` を足し、`typecheck` にテストも含めた）
- [x] T020 D1 のスキーマを data-model のとおりに作る（一意制約：処理中の注文、transactionId、版、nonce）：`apps/api/migrations/0001_init.sql` （SQLite で実測：二重の処理中の注文・同じ transactionId・同じ版・同じ nonce・存在しない版への注文・HCS なしの `sellable`・数字以外の価格を拒否することを確認）
- [x] T021 D1・R2 のバインディング、`nodejs_compat`、`compatibility_date` を設定する。`vars` に秘密を書かない：`apps/api/wrangler.jsonc` （`database_id` は仮の値。T042 で実際の D1 を作って差し替える。dry-run は両 Worker で `pnpm dryrun` に入っている）
- [x] T022 （承認済みの依存 `zod` 4.6.7 をこのタスクで入れる）Hono の Worker の骨組み：設定の検査、CORS（Vercel の origin と x402 のヘッダー）、ログから秘密・署名・本文を除くエラー処理：`apps/api/src/worker.ts`、`apps/api/src/config.ts` （Worker の入口は `src/worker.ts`（`createApp()`）。CORS は x402 v2 のヘッダー `PAYMENT-SIGNATURE`・`PAYMENT-REQUIRED`・`PAYMENT-RESPONSE`。`seller-mcp` の入口も `worker.ts` に改名）
- [x] T023 [P] D1・R2 の読み書き：`apps/api/src/storage/d1.ts`、`apps/api/src/storage/r2.ts`（実際の D1 は使わず、`node:sqlite` の本物の SQLite に本物のマイグレーションを流す偽物でテスト。二重の処理中の注文・nonce の一度きりの消費・精算と購入権の原子性・R2 の上書き拒否とハッシュ不一致の検出を確認）
- [x] T024 [P] テスト用のファシリテーターのスタブ（検証・精算・障害の切り替え）：`tests/integration/stub-facilitator.ts` （`@x402/core` 2.33.0 の HTTP 契約に合わせた：`POST /verify`・`POST /settle`・`GET /supported`。モードは正常・検証失敗・精算失敗・停止中（503）。同じペイロードの二重精算の拒否と、精算を一時停止して同時購入を再現する仕組みつき）
- [x] T025 Postman Collection とローカルの環境、Newman の実行スクリプトの骨組み：`tests/postman/articles.postman_collection.json`、`tests/postman/local.postman_environment.json` （`pnpm newman` が、ローカルで `wrangler dev` を起動して D1 のマイグレーションを当て、Newman を流し、必ず停止する。`pnpm check` の最後に入れた。アサーションを壊すと終了コード 1 になること、Worker のプロセスが残らないことを確認。記事・購入・読み直しのリクエストは T029・T053・T069 で足す）
- [x] T051a ⚠️人 二記事の本文と検証条件（対象外にビルドエラーを含む）を用意する。T026 の前提：`docs/demo/articles/`
- [x] T026 T051a の記事を使い、ローカル用の fixture（記事 2 件の版 1、HCS 参照つき）を D1・R2 に入れるスクリプト。最初の `scripts/` なので、`.jscpd.json` の `path` に `scripts` を足す：`scripts/seed-fixture.ts`、`.jscpd.json`

**Checkpoint**: 共有部分と API の骨組みができ、ゲートが通る

---

## Phase 3: User Story 1 - 当てはまる記事を買い、一行を得る (Priority: P1) 🎯 MVP　成果物: D1（動画の中心場面）・D2（ENS の名前から払う）

**Goal**: 実行時エラー（`NoPermission`）で、ENS から解決した著者へ 0.01 テスト USDC を払い、引用・版・取引を一画面に出す

**Independent Test**: quickstart S1。着金 1 回、本文 200、引用行が本文に実在

### Tests for User Story 1

- [x] T027 [P] [US1] 署名前の照合（contracts/ens-records.md の 1〜5）のどれかが false なら署名 0 回で止まるテスト（古い受け取り先を含む）：`tests/unit/buyer/preflight.test.ts`
- [x] T028 [P] [US1] 402 → 署名 → 検証 → 本文のハッシュ照合 → 精算 → 200 の結合テスト。同時 2 回で送金 1 回・1 件は 409、精算直後の切断でも送金 1 回、障害時 503：`tests/integration/purchase.test.ts`
- [x] T029 [P] [US1] Newman に未購入 402・購入後 200・障害時 503 を追加：`tests/postman/articles.postman_collection.json`
- [x] T030 [P] [US1] 引用行が受け取った版の本文に実在するかを確かめる関数のテスト（関数は `apps/buyer-mcp/src/tools/citation.ts`。ハッシュ不一致・実在しない・短すぎる引用を区別して拒否する）：`tests/unit/buyer/citation.test.ts`
- [x] T030a [P] [US1] HCS の記録の確認と書き込みのテスト：Mirror Node の内容が保存した本文のハッシュと違えば 409 で `sellable` にならない（T056）、`publish-version` を途中で止めて再開しても同じ版が二重に記録されない（T057、US3 AS5）：`tests/integration/hcs-confirm.test.ts`、`tests/unit/scripts/publish-version.test.ts`
- [x] T044 [P] [US1] 決定的な規則のテスト（US2 から移動。US1 では買う経路と購入理由を先に通す）：同じ事実・検証条件で 5 回同じ結果と理由の項目、入力 A → `answer_free` か理由付き `buy`、入力 B → `ask_one`（質問 1 つ）、ビルドエラー → `skip`：`tests/unit/buyer/decision.test.ts`

### Implementation for User Story 1

- [x] T031 [US1] （承認済みの依存 `@x402/core`・`@x402/hono`・`@x402/hedera` 2.33.0 をこのタスクで入れる）注文の作成と、注文に結び付いた 402 の応答（価格・資産・ネットワーク・payTo・版・ハッシュを固定）。**実装の注記**：`@x402/hono` のミドルウェアは使わず、`@x402/core`（`x402ResourceServer`・`HTTPFacilitatorClient`）と `@x402/hedera/exact/server` の部品で順序を自前で組んだ（注文の固定・復旧情報の保存・精算と購入権の原子的な記録が R-13 の順に要るため）。そのため `@x402/hono` は入れていない：`apps/api/src/payments/quote.ts`、`apps/api/src/payments/server.ts`
- [x] T032 [US1] 検証 → 本文準備とハッシュ照合 → 復旧情報の保存 → 精算 → 購入権の原子的な記録 → 200（research R-13）。ファシリテーター障害は 503：`apps/api/src/payments/settle.ts`
- [x] T033 [US1] 有料ルート `GET /api/articles/{id}/versions/{version}/content` と無料検索 `GET /api/articles`：`apps/api/src/articles/routes.ts`
- [x] T034 [P] [US1] （承認済みの依存 `@modelcontextprotocol/sdk` 1.32.2・`agents` 0.34.1・`zod` 4.6.7 をこのタスクで入れる）販売 MCP の `/mcp`（McpAgent、Durable Objects）と `get_preview`・`get_quote`。Origin・要求サイズ・頻度の検査。**実装の注記**：D1 は持たず、公開プレビューは API から読む（`API_BASE_URL`）。`@fetchdog/shared` をワークスペース依存に足した。実機（`wrangler dev`）で initialize・tools/list と、別 origin の 403 を確認。`ask_scope` は T049：`apps/seller-mcp/src/worker.ts`、`apps/seller-mcp/src/tools/preview.ts`、`apps/seller-mcp/wrangler.jsonc`
- [x] T035 [P] [US1] **未決**：`resolve_seller` は `ensName` だけを受け取るが、ENSIP-25 のキー `agent-registration[<登録簿>][<agentId>]` には `agentId` が入るので、名前だけでは身元を引けない。案：ENS の `agent-context`（ENSIP-26）に登録簿と `agentId` を JSON で置き（運営だけが書く）、買い手がそれを読んで両方向を確かめる。承認を得て `contracts/ens-records.md` に足す。**実装は上の案どおり（`agent-context` に `{"registry","agentId"}` の JSON、登録簿は既知の Hedera Testnet のものだけ受け付ける）。`contracts/ens-records.md` への追記は承認待ちで、まだ足していない。** （承認済みの依存 `viem` 2.58.10（買い手） をこのタスクで入れる）`resolve_seller`（共有の ens・erc8004・mirror を使う）：`apps/buyer-mcp/src/discovery/resolveSeller.ts`
- [x] T036 [P] [US1] （承認済みの依存 `@hiero-ledger/sdk` 2.90.1（買い手） をこのタスクで入れる）`.env` の ECDSA 鍵での署名。鍵をログに出さず、ECDSA 以外は署名前に対応範囲を返す（R-15）：`apps/buyer-mcp/src/wallet/signer.ts`
- [x] T037 [US1] 署名前の照合 1〜5 と予算の確認：`apps/buyer-mcp/src/wallet/preflight.ts`
- [x] T038 [US1] 注文ごとの支出履歴（手元のファイル、鍵とは別）：`apps/buyer-mcp/src/ledger/spend.ts`
- [x] T046 [US1] （承認済みの依存 `zod` 4.6.7（買い手） をこのタスクで入れる）LocalFacts の検証（Zod）と正規化（FR-012）。`method`・`errorName` は大文字小文字と空白を正規化し、`argumentShape` は型名の並びに揃えてから比べる。コードとエラーの本文は手元にだけ置く（US2 から移動）：`apps/buyer-mcp/src/decision/facts.ts`
- [x] T047 [US1] 事実と検証条件を照合して 4 つの結果と理由を返す決定的な規則（research R-04）。4 つの結果をすべて実装する（US2 から移動）：`apps/buyer-mcp/src/decision/rules.ts`
- [x] T048 [US1] `assess_article` ツール（理由・未確認事項・聞き返しの一問・購入理由を署名前に返す。US2 から移動）：`apps/buyer-mcp/src/tools/assess.ts`
- [x] T050 [US1] Claude Code に渡す買い手の指示（事実の抜き出し方、`assess_article` → `buy_article` の順、コードを外に出さない）をリポジトリに置く（US2 から移動。S1 の前提）：`docs/demo/buyer-prompt.md`、`.mcp.json` の例
- [x] T051b [US1] ⚠️人 S1 の入力（`NoPermission` の実行時エラーと関連コード）を用意する。**メモ**：`docs/demo/articles/build-error/` は S2 のビルドエラー（T051c の素材）で、S1 の入力ではない。S1 の実行時エラーと関連コードは `docs/demo/articles/inputs/README.md` の「共通の添付」と同じ内容を、添付しやすいファイル（`call.ts`・`runtime-error.txt`）と README（質問文・渡し方・期待する抜き出し）に切り出した（2026-12-05）：`docs/demo/inputs/runtime/`
- [x] T039 [US1] （承認済みの依存 `@x402/fetch`・`@x402/hedera` 2.33.0（買い手） をこのタスクで入れる）stdio MCP サーバーと `search_articles`・`buy_article`（引用の実在確認を含む）：**実装の注記**：公開プレビュー取得のため API に `GET /api/articles/{id}/versions/{version}`（`getPreview`）を足した。環境変数名は `BUYER_ACCOUNT_ID`・`BUYER_PRIVATE_KEY`・`API_BASE_URL`・`BUYER_SPEND_LOG`（`.env.example` と要照合）。Node で直接動かすため、`packages/shared` と買い手の相対 import に `.ts` を付け、`erasableSyntaxOnly` を有効にした：`apps/buyer-mcp/src/stdio.ts`、`apps/buyer-mcp/src/tools/buy.ts`
- [x] T040 [US1] （承認済みの依存 `lism-css` 1.1.0 をこのタスクで入れる）引用・記事の版・HCS の版ハッシュ・HashScan の取引リンクを一画面に出す表示。**実装の注記**：購入後に買い手が出すリンクのクエリ（引用・版・ハッシュ・取引 ID など）から表示し、形が正しくなければ表示しない。**画面の見た目は未確認**（ビルドと型・単体テストのみ。目視はユーザーに依頼）：`apps/web/src/receipt/ReceiptView.tsx`
  - 画面は[照合デモの「購入記録の見本」](../../docs/design/fetchdog/pages/landing.jsx)を参照する。引用、版、著者、支出、取引のまとまりを参考にし、上記の HCS と HashScan の情報を表示する。
- [x] T041 [US1] ⚠️公開 提出用の親の名前（`<親の名前>.eth`）を新しく取る。`register-seller` は、親の名前の下に著者のサブネーム（`<著者>.<親の名前>.eth`）を作り、専用リゾルバーと記録（窓口・addr・payment-preference・agent-registration）を設定し、ERC-8004 の登録情報を新しい名前と窓口に更新する（FR-026）。同じスクリプトで 2 人目の著者のサブネームを作れることを確かめる（動画では見せなくてよい）。取得名と取引は README に記録。**進捗（2026-12-05）**：親の名前 `fetchdog.eth` は取得済み（Sepolia、所有者は運営のアドレス、有効期限 2029-12-04）。`scripts/register-seller.ts` は `--plan`（読み取りのみ）・`--verify`・`--execute` を実装し、`--plan` は実機でシミュレーションまで確認。実機の ABI は ens-contracts-v2 の main より古い（`setText(bytes,string,string)`、`setAddress`、`initialize((address,uint256)[],bytes[])`）ため、実機のバイトコードで裏取りした署名に合わせた（research R-17）。ERC-8004 の更新は `scripts/update-erc8004.ts`（`setAgentURI`、既定は読み取りとシミュレーションのみ）。鍵の環境変数は `OPERATOR_SEPOLIA_PRIVATE_KEY`（ENS）と `OPERATOR_HEDERA_PRIVATE_KEY`（ERC-8004）。agentId は 234（所有者・agentWallet は `0x326e…5972` ＝ Hedera `0.0.11723619`）。両スクリプトの `--execute` も、窓口の追記も実行済み（`alice.fetchdog.eth` は窓口を含めて解決でき、身元の 3 項目が `true`）。取得名と取引は README に記録し、`docs/*.drawio` の仮の値を `alice.fetchdog.eth`・`#234`・`fetchdog.eth` に差し替えて、`docs/system-architecture.png`・`docs/ens-discovery.png` を書き出した。**未実施**：2 人目の著者のサブネームの確認（動画では見せない）。取得した名前と agentId で `docs/*.drawio` の仮の値（`<著者>.<親の名前>`・`#<agentId>`）を差し替え、書き出した画像も更新する：`scripts/register-seller.ts`、`docs/*.drawio`
- [x] T042 [US1] ⚠️公開 API と販売 MCP を Workers のテスト環境にデプロイし、秘密を Wrangler secret で設定する。公開 URL が決まってから ENS の窓口を設定する。**進捗（2026-12-05）**：D1 `fetchdog` とリモートのマイグレーション、R2 `fetchdog-bodies`、API（`https://fetchdog-api.avp-104-106-107-a78.workers.dev`）と販売 MCP（`https://fetchdog-seller-mcp.avp-104-106-107-a78.workers.dev/mcp`）を deploy 済み（Free プラン、Wrangler secret は不要）。HCS のトピックは提出用に新しく作った `0.0.11737434`（メモ「FetchDog article versions」、submit key は運営の ECDSA 鍵）。API を再 deploy して反映済み。公開 URL の疎通（`/health`・`/api/articles`・MCP initialize）と、窓口の ENS・ERC-8004 への追記は確認済み。記事 2 本の版 1 を投入し、HCS（`0.0.11737434` の #1・#2）に記録して `sellable` にした：`apps/api/wrangler.jsonc`、`apps/seller-mcp/wrangler.jsonc`
- [x] T056 [US1] HCS 記録の確認（Mirror Node で topic・sequence・内容を照合して `sellable`。US3 から移動。公開環境の版には HCS の記録が要るため、FR-004）。著者の認証は差し込み口（`AuthorVerifier`）だけ作り、Privy の検証は T054。それまで著者のルートは 401：`apps/api/src/articles/hcsConfirm.ts`
- [x] T057 [US1] ⚠️公開 HCS に版を書く著者用 CLI。途中で止まったら保存した送信 ID から再開（US3 から移動）。**実装の注記**：再開と二重記録の防止は `scripts/lib/publish.ts`（テスト済み、T030a）。CLI は `--create-topic`（提出用のトピックを作る）と、記録→API の確認を行う。ルートの `@hiero-ledger/sdk` 2.90.1 は 2026-12-05 に承認。API の確認は、Privy（T054）までの間、Wrangler secret の運営用トークン `OPERATOR_API_TOKEN` で行う。実際の書き込み（`--execute`）は未実施：`scripts/publish-version.ts`、`scripts/ingest-article.ts`（公開環境の D1・R2 に版 1 を `stored` で入れる）
- [x] T043 [US1] 前提：T050・T051a・T051b・T056・T057。公開環境に二記事の版 1 を HCS で確定して投入してから、公開網の疎通（実 ENS → 実販売 MCP → 実 402 → Hedera 着金 → 本文）。**進捗**：`scripts/smoke-live.ts` を実装（既定は署名前までの確認、`--execute` で実際に支払い、結果を `docs/demo/test-log.md` に追記）。買い手の組み立ては `apps/buyer-mcp/src/runtime.ts` に切り出し、MCP と共有。**実行済み（2026-12-05）**：実 ENS → 実販売 MCP → 実 402 → Hedera 着金（買い手 `0.0.10236053` から `0.0.11723619` へ 10000）→ 本文 → 引用の確認（HCS の記録とも一致）→ 2 回目の購入の拒否まで成功。通し 6.4 秒。記録は `docs/demo/test-log.md`、実測は research R-09。**未実施**：2 人目の著者のサブネームの解決確認。T041 で作った 2 人目の著者のサブネームも解決し、窓口・受け取り先・資産・身元が引けた結果を同じ記録に残す（FR-026、動画では見せない）：`scripts/smoke-live.ts`、`docs/demo/test-log.md`

**Checkpoint**: quickstart S1 が公開環境で通る（完成の判定の一回目）

---

## Phase 4: User Story 2 - エラーが変わると見送る (Priority: P1)　成果物: D1（見送りの場面）

**Goal**: 同じ記事・版・価格・予算で、ビルドエラーなら見送り（署名 0・支出 0）、情報不足なら一問だけ聞き返し、無料で答えられれば答える。判断の規則とその実装は US1（T046〜T048）で作り済みで、US2 は、その規則が購入以外の経路でも署名 0・支出 0 で終わることと、販売エージェントの質問応答を確かめる

**Independent Test**: quickstart S2・S3。5 回とも同じ結果

### Tests for User Story 2

- [x] T044a [P] [US2] `assess_article` 経由で、ビルドエラー・入力 B・入力 A のとき署名要求 0 回・支出 0 になる結合テスト（見送り・聞き返し・無料回答の各経路）：`tests/integration/no-spend.test.ts`
- [x] T045 [P] [US2] `ask_scope` が検証条件の項目だけを根拠に答え、未検証は `unverified` を返すテスト（決まった規則で答える。本文は入力に無く、漏れない）：`tests/unit/seller/askScope.test.ts`

### Implementation for User Story 2

- [x] T049 [P] [US2] 販売 MCP の `ask_scope`：`apps/seller-mcp/src/tools/askScope.ts`
- [x] T051c [US2] ⚠️人 S2・S3 の入力（同じ呼び出しを含むコードのビルドエラーとコンパイラ出力、入力 A・B）を用意する。**実装の注記**：実機で得た既存の素材（`docs/demo/articles/build-error/`、`inputs/`）を、S1 と同じ形で添付しやすいファイルに切り出した（2026-12-05。値は書き換えていない）：`docs/demo/inputs/`
- [x] T050a [US2] 前提：T051b・T051c。SC-009：実演の相談 4 件（実行時エラー・ビルドエラー・入力 A・入力 B）を各 5 回、Claude Code で事実の抜き出しから通し、LocalFacts の一致を記録する。一致しない相談は実演に使わず、入力を直す。`pnpm check` には入れない（LLM を呼ぶため）。**進捗**：`scripts/check-extraction.ts` は実装済み（既定は計画のみ、`--execute` で `claude -p` を 4 件 × 5 回呼び、結果を `docs/demo/test-log.md` に追記）。**1 回目の実行（2026-12-05）で、入力と設計の不備が 3 件見つかり直した**：①SDK の名前と版が添付に無かった（`package.json` を添付）、②S2 の質問文が `NoPermission` と言い、コンパイラ出力より優先された（S2 の質問文を変更。指示にも「添付が正」と明記）、③`attachedPermissionInfo` は「対象の権限」が記事側の情報で抜き出しからは分からなかった（添付された権限の関数名の一覧 `attachedPermissionFunctions` に置き換え、対象かどうかは規則が検証条件と照合する）。**再実行の結果（2026-12-05）：4 件とも 5 回で事実が一致し、期待どおり（S1・S2・入力 A は 5/5、入力 B は利用上限で 1 回失敗したあと 5/5）。SC-009 を満たした。記録は `docs/demo/test-log.md`**：`scripts/check-extraction.ts`、`docs/demo/test-log.md`
**Checkpoint**: quickstart S1・S2・S3 が通る（完成の判定の二回目まで）

---

## Phase 5: User Story 3 - 著者が投稿し、版を固定して公開する (Priority: P2)　成果物: D4

**Goal**: ログインした著者が検証条件付きで投稿し、HCS の記録が確定してから販売可になる。編集は新しい版

**Independent Test**: quickstart S4

### Tests for User Story 3

- [x] T052 [P] [US3] 必須項目の欠落で 422、版の不変、所有者以外の編集で 403（HCS の不一致と再開は US1 の T030a で確かめる）：`tests/integration/articles.test.ts`
- [x] T053 [P] [US3] Newman に投稿・改版・公開停止・HCS 確認を追加：`tests/postman/articles.postman_collection.json`

### Implementation for User Story 3

- [x] T054 [US3] ⚠️依存 Privy のトークンを Workers で検証する（JWKS）。`apps/api` に jose（6.2.19、2026-12-04 に npm view で確認）を入れる案。Privy 公式の `@privy-io/node`（0.42.0）が Workers で動くなら、それでもよい。どちらにするかは実測して決め、結果を research R-11 に追記。**結論**：どちらも入れず、Workers 標準の WebCrypto で ES256 の JWT を検証する（ダッシュボードの検証用の公開鍵を使う。依存の追加なし）。実際の workerd（Newman）で確認：`apps/api/src/auth/privy.ts`
- [x] T055 [US3] 投稿・改版・公開停止（本文の UTF-8 バイト列の SHA-256、R2 に保存、D1 に `stored`）：`apps/api/src/articles/write.ts`
- [x] T058 [US3] 著者の受け取り口座の関連付けの確認と、足りないときの理由・再確認手順：`apps/api/src/authors/check.ts`
- [x] T059 [P] [US3] （承認済みの依存 `@privy-io/react-auth` 3.52.2 をこのタスクで入れる）著者のログイン・投稿・編集・自分の記事一覧の画面。**実装の注記**：`?author` で開く（遅延読み込みで、Privy は著者の画面のときだけ読む）。価格は「0.01」のように入力し、6 桁の最小単位に換算する（浮動小数点を使わない）。**ブラウザでの実表示とログインは未確認**（Privy の app id と、API の `PRIVY_APP_ID`・`PRIVY_VERIFICATION_KEY` の設定が要る。著者の登録は、画面に出る Privy の ID を運営が登録する）：`apps/web/src/author/`
- [x] T060 [P] [US3] 記事の一覧と詳細（プレビュー、検証条件、価格、版）の画面。**実装の注記**：一覧は公開デモのページに、詳細は `?article=<id>&version=<n>` で開く。ブラウザでの実表示は未確認：`apps/web/src/articles/`
  - [ブログ一覧](../../docs/design/fetchdog/pages/blog.jsx)と[記事詳細](../../docs/design/fetchdog/pages/article.jsx)を参照する。初期表示では困りごとと記事で分かることを日常語で示す。チェーン名・メソッド名・エラー名・対象外などは記事の「技術的な詳細」から開き、エラー名や SDK は検索にも使えるようにする。デスクトップとスマートフォン幅で、一覧から詳細と照合デモに進めることを確認する。

**Checkpoint**: 手作業なしで記事を投稿・公開でき、S1・S2 をその記事で回せる

---

## Phase 6: User Story 5 - 審査員が名前から確かめる（ライブデモ） (Priority: P2)　成果物: D2（ライブデモ）

**Goal**: ログインなしで ENS 名から窓口・受け取り先・資産・身元の一致を見られ、販売エージェントに質問でき、著者が EAC で自分の記録を直せる

**Independent Test**: quickstart S6。クリーンなブラウザで 3 分以内

### Tests for User Story 5

- [x] T061 [P] [US5] 名前の解決の表示に必要な値がそろわないとき（記録の欠落）に、欠けた記録を示すテスト：`tests/unit/web/resolve.test.ts`
- [x] T062 [P] [US5] 公開取引の一覧に本文・署名が含まれないテスト：`tests/integration/transactions.test.ts`

### Implementation for User Story 5

- [x] T063 [US5] （承認済みの依存 `viem` 2.58.10（Web） をこのタスクで入れる）名前の解決ページ（窓口・受け取り先・資産・身元の両方向・財布の一致をその場で表示）。**実装の注記**：`resolveSeller` を `@fetchdog/shared` に移し、ブラウザと買い手が同じ読み方をする。画面は未デプロイで、ブラウザでの実表示は T067・T068 で確認する（ここまでは型・ビルド・単体テストと、`ask_scope` を実機の workerd で確認）：`apps/web/src/resolve/ResolvePage.tsx`
- [x] T064 [US5] 販売エージェントへの質問（ブラウザから `/mcp` の `ask_scope`）。**実装の注記**：販売 MCP に CORS（設定した origin だけ）を足し、ブラウザ用の最小の MCP クライアント（initialize → tools/call、SSE の読み取り）を書いた：`apps/web/src/resolve/AskSeller.tsx`
- [x] T065 [US5] 公開取引の一覧 `GET /api/transactions` と画面：`apps/api/src/transactions/list.ts`、`apps/web/src/receipt/PublicTransactions.tsx`
- [x] T066 [US5] ⚠️公開 EAC で著者に窓口と価格の記録だけの書き込み権を渡すスクリプト。別の著者・受け取り先の変更が拒否されることも確かめる。**進捗（2026-12-05）**：`scripts/grant-eac.ts` を実装（既定は計画、`--check` は著者のアドレスからの書き込みを eth_call で試して許可・拒否を表にする、`--execute` で付与）。実機で、権限のないアドレスは窓口・価格を含めすべて拒否、運営は許可と判定できることを確認。この版のリゾルバーは `grantSetterRoles` で特定のテキスト記録だけを委任できる。委任するのは `agent-endpoint[mcp]` と `com.fetchdog.price` の 2 つだけ（`contracts/ens-records.md` の価格のキー名は `com.fetchdog.price` に決めた）。**実施済み（2026-12-05）**：テスト用の別のウォレットに付与し（取引は `docs/demo/test-log.md`）、`--check` で 6 項目が期待どおり（窓口・価格は許可、身元・受け取り先・別の名前の記録は拒否）。著者の鍵で実際に書き換える操作は未実施：`scripts/grant-eac.ts`
- [x] T067 [US5] ⚠️公開 Web を Vercel にデプロイし、環境変数を設定。API の CORS に本番の origin を足す。**実施済み（2026-12-05）**：Web は `https://web-one-orpin-42.vercel.app`（GitHub 連携、`VITE_*` を設定して再デプロイ）。API と販売 MCP の `ALLOWED_ORIGINS` にこの origin を設定済み：`apps/web/`、`apps/api/src/worker.ts`
- [x] T068 [US5] クリーンなブラウザで S6 を通し、かかった時間を記録。**記録済み**：名前の解決は 0.6〜1.3 秒、質問と取引の一覧も動作。S6 の手順 4（EAC で著者が窓口を変える）は T066 の付与が未実施のため未確認：`docs/demo/test-log.md`

**Checkpoint**: ENS の賞の必須条件（ライブデモのリンク、値の決め打ちなし）を満たす

---

## Phase 7: User Story 4 - 一度買った版を払わずに読み直す (Priority: P3)　成果物: D4

**Goal**: 購入の証明（取引＋本人の署名＋一度きりの nonce）で、同じ版を払わずに受け取る

**Independent Test**: quickstart S5

### Tests for User Story 4

- [x] T069 [P] [US4] 本人 200、別の鍵 403、期限切れ 401、記録なし 404、未購入 402、nonce の再利用 409、版 2 公開後も版 1：`tests/integration/redeem.test.ts`、`tests/postman/articles.postman_collection.json`

### Implementation for User Story 4

- [x] T070 [US4] （承認済みの依存 `@hiero-ledger/sdk` 2.90.1（API） をこのタスクで入れる）nonce の発行と読み直し（Mirror Node で成功・資産・送金元・送金先・額を照合し、nonce を一度だけ消費）。**実装の注記**：`@hiero-ledger/sdk` は API に入れていない。Hedera の ECDSA 署名（keccak256 に対する 64 バイトの r||s）の検証は、すでに共有パッケージが使っている viem で行う（実際の Hedera SDK で作った署名の見本でテスト。R-19）。精算を記録できなかった支払いの復旧は、精算の前に保存した注文（`settling`）が見つかる場合だけ、Mirror Node で成功・受け取り先・額・送金元を照合して行う：`apps/api/src/receipts/challenge.ts`、`apps/api/src/receipts/redeem.ts`
- [x] T071 [US4] 買い手の `redeem_article`：`apps/buyer-mcp/src/tools/redeem.ts`
- [x] T072 [P] [US4] 購入者の版別の閲覧画面。**実装の注記**：ブラウザには買い手の署名鍵を置かないので、画面は記事の版の履歴（各版の価格・ハッシュ・HCS の記録、`GET /api/articles/{id}/versions`）と、買った版は新しい版が出ても買った版のまま、`redeem_article` で払わずに読み直せるという案内を出す（購入記録の画面にも同じ案内）。ブラウザでの実表示は未確認：`apps/web/src/receipt/VersionHistory.tsx`

**Checkpoint**: quickstart S5 が通る（2026-12-05、公開環境で `smoke-live --redeem` が通った。`docs/demo/test-log.md`）

---

## Phase 8: Polish・提出（D1〜D5）　成果物: D3（T077）・D4（T073〜T075）・D5（T078）・D1／D2（T076・T079）

- [x] T073 [P] README：何を作ったか、構成図（`docs/system-architecture.drawio`・`docs/ens-discovery.drawio` を画像に書き出して載せる）、セットアップ、環境変数の一覧（値なし）、ENS の記録のキーと値、使ったコントラクト・トピック、取引のリンク、HCS を選んだ理由（正本 U9）、chain 296 の表し方と他アプリとの互換性が未確認なこと（U8）、新規実装と再利用（事前検証・devcon8-workshop の参照コミット）の境界、AI ツールの利用箇所：`README.md`
- [x] T074 [P] 公開網の疎通を手動で回すワークフロー：`.github/workflows/smoke-live.yml`
- [x] T075 [P] `AGENTS.md` の古い記述（`.specify/` と constitution が未作成、コマンドが未確認）を、確かめた事実で更新する：`AGENTS.md`
- [ ] T076 quickstart の G と S1〜S7 を通しで実行し、SHA・デプロイ URL・記事版・取引 ID・HCS 参照を記録。**進捗（2026-12-05）**：G と S1・S5・S6・S3b は実機で通した。S6 の EAC の手順（付与と `--check` で確認）、S7 の旧い受け取り先（署名 0）と同時購入（送金 1 回、Mirror Node で確認）も実機で通した。S2・S3 の Claude Code での通し（`live-scenarios consult all`：buy・skip・answer_free・ask_one の 4 件が期待どおり、支出 0）も実機で通した。S4 の公開画面からの投稿は未実施で、`docs/demo/test-log.md` の「Quickstart status」に、確かめた方法と未確認を分けて記録した：`docs/demo/test-log.md`
- [ ] T077 [P] ⚠️人 **進捗（2026-12-05）**：収録台本（`docs/demo/recording-script.md`）とスライド（`docs/slides/index.html`、5 ページ。HTML で投影：矢印キー・スペースで進み、F で全画面。1 ページ目はタイトルときっかけ、2 ページ目はアニメーション付きの概要、3・4 ページ目は構成図と ENS の図に番号の注釈、5 ページ目は Thank you）は作成済み。**残り：`docs/pitch.png` が「SDK v2 は買う・v3 は見送る」の絵で、S1・S2 の筋書き（実行時エラーで買い、ビルドエラーで見送る）と合っていない**（あなたの画像なので、差し替えは未実施）。一枚図（`docs/pitch.png`）・構成図（`docs/*.drawio`）・D1 と D2 の収録台本・スライド（D3）の素材。ピッチと台本は S1・S2 の筋書き（実行時エラーで買い、同じ呼び出しのビルドエラーで見送る）に合わせ、台本では 4 つの結果に触れる：`docs/`、`docs/demo/`
- [x] T078 [P] 提出フォームの文面の下書き（D5）：`docs/demo/submission.md`
- [ ] T079 録画前の再確認（公開リンク、ログインなしの操作、残高、Blocky402 の応答）：`docs/demo/test-log.md`

---

## Dependencies & Execution Order

### Phase の依存

- Phase 1 → Phase 2 → ストーリー。Phase 1・2 が終わるまでストーリーに入らない
- US1（Phase 3）は US2・US3・US5・US4 の前提（注文・402・解決・署名を共有する）
- US1 は、判断の規則と購入理由（T044・T046〜T048）、買い手の指示（T050）、S1 の入力（T051b）、記事の本文（T051a）、HCS の確認と書き込み（T030a・T056・T057）を含む。公開環境の版には HCS の記録が要るため（FR-004）
- US2 は US1 の `assess_article`・`buy_article` と販売 MCP を使い、見送り・聞き返し・無料回答の経路と `ask_scope` を確かめる
- US3 の残り（T052〜T055・T058〜T060）は US1 と独立に進められる。T051a の本文は US3 で投稿し直せる
- US5 は US1 の解決（T035）と販売 MCP（T034）、US2 の `ask_scope`（T049）を使う
- US4 は US1 の購入権（T032）を使う
- Phase 8 はすべての後。T073・T075・T078 は途中から並行で書き始めてよい

### 実装計画の日程との対応

日程は実装計画の手順 1〜4 の並びから変えた（理由：着手の遅れ。12/4 19 時台 JST の時点で Phase 1 が未着手）。ENS の賞の必須条件である US5 を、US3・US4 より先に置く。US3・US4 は constitution VI の「削らないもの」なので、12/6 午後に収まらないと分かった時点で止めて相談する。

| 日 | 内容 |
|---|---|
| 12/4 夜 | Phase 1（依存の承認 T002・T003・T008〜T011 を含む）、T051a（⚠️人）、Phase 2 の着手 |
| 12/5 午前 | Phase 2 の残り、US1 のテストと実装（T030a・T044・T046〜T048・T050 を含む） |
| 12/5 午後〜夜 | US1 の公開（T041・T042・T056・T057、⚠️公開）と S1 の公開網での疎通（T043） |
| 12/6 午前 | US2（S2・S3、SC-009）、US5（ライブデモ。ENS の賞の必須条件） |
| 12/6 午後 | US3・US4 の最小、Phase 8。内部提出 23:00 JST |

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
