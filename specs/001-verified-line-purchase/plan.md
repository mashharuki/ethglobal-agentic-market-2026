# Implementation Plan: FetchDog：その一行を確かめた人に、AIが払う（提出 MVP）

**Branch**: `001-verified-line-purchase` | **Date**: 2026-12-04 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/001-verified-line-purchase/spec.md`

## Summary

エラーで困った開発者の AI（Claude Code）が、著者の検証条件と手元のコードを照合し、
「無料で答える・一つ聞き返す・買う・見送る」を決める。買うときは著者の ENS 名から窓口・受け取り先・
資産を引き、Hedera Testnet の x402（0.01 テスト USDC）で 1 回払いし、版を HCS で固定した本文から
一行を引用する。構成は実装計画の「アプリの境界」に従い、Web（Vercel）、API 兼 x402 リソースサーバー
と販売 MCP（Cloudflare Workers）、買い手の stdio MCP（開発者の PC）、OpenAPI から生成する共有型、
著者用 CLI の 6 つに分ける。判断の再現性（FR-012）のため、**判断は買い手 MCP の決定的な規則で行い、
LLM は手元のエラーとコードから事実を抜き出す役と、結果の説明だけを担う**（research R-04）。

## Technical Context

**Language/Version**: TypeScript（ワークスペースで 1 つの版に固定。research R-02）、Node.js 26.13.1（`.nvmrc`）

**Primary Dependencies**:
- Web：React 19、Vite 8、Privy（著者ログイン）、lism-css
- API：Hono、Zod、x402 v2（`@x402/core`・`@x402/hono`・`@x402/hedera`）、`@hiero-ledger/sdk`（ECDSA 検証のみ）
- 販売 MCP：MCP TypeScript SDK、Cloudflare Agents SDK（`McpAgent`、Streamable HTTP、Durable Objects）
- 買い手 MCP：MCP TypeScript SDK（stdio サーバー＋リモート MCP クライアント）、`@x402/fetch`、viem
- 共通：viem（ENS・ERC-8004 の読み取り）、`openapi-typescript`
- 著者 CLI：`@hiero-ledger/sdk`（HCS への書き込み）、viem（ENS の記録・EAC）、tsx

**Storage**: Cloudflare D1（記事・不変の版・注文・購入権・nonce・HCS 参照）、非公開の Cloudflare R2（版ごとの本文と実測ログ）。買い手の支出履歴は手元のファイル（research R-07）

**Testing**: Vitest（単体・結合）、Newman（Postman Collection による API の結合）、MCP SDK クライアントでの initialize/list/call、`scripts/smoke-live.ts`（公開網の疎通、手動）

**Target Platform**: Vercel（Web）、Cloudflare Workers（API・販売 MCP、`nodejs_compat`）、開発者の PC（買い手 MCP・著者 CLI、Node 26）

**Project Type**: pnpm workspace のモノレポ（Web アプリ＋ 2 Worker＋ローカル MCP＋共有パッケージ＋ CLI）

**Performance Goals**: デモの一連の操作が人の待てる時間で終わること。購入（402 → 署名 → 精算 → 本文）が 1 回 30 秒以内、名前の解決と表示が 10 秒以内（目安。公開環境で実測して記録する）

**Constraints**:
- テストネットのみ（Ethereum Sepolia、Hedera Testnet）。値の決め打ちなし（受け取り先・窓口・資産は毎回 ENS から）
- 秘密は `.env`、デプロイ先は Wrangler secret と Vercel の環境変数だけ。HCS の書き込み鍵は Workers に置かない
- Workers の CPU 時間と大きさの上限（Free プランの上限は記憶ベースで未確認。research R-09）
- 締め切り：内部 2026-12-06 23:00 JST、提出 2026-12-07 02:00 JST
- From Scratch：事前検証のコードはコピーしない

**Scale/Scope**: 著者 1 人（仕組みは複数可）、記事 2 件、版 2 つ、購入者は開発者と審査員の少数。画面は一覧・詳細・投稿・購入者の版別閲覧・名前の解決の 5 種程度

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 確認 | 結果 |
|---|---|---|
| I. ゴールと完成の判定 | 全ストーリーが D1〜D5 に対応（US1・US2→D1/D2、US3→D4、US4→D4、US5→D2）。完成の判定は quickstart の S1・S2 | PASS |
| II. 範囲の内と外 | 構成は実装計画の境界どおり。狙わない賞の統合・返金・ファシリテーター自営なし。販売 MCP に支払い操作なし（FR-022） | PASS |
| III. 品質の最低線 | 9 項目のゲートを CI と `pnpm check` に入れる。**雛形との差**：`apps/web` が oxlint、`knip.json` が別プロジェクトの設定 → Phase 1 の最初のタスクで是正（R-01・R-03） | PASS（是正タスク付き） |
| IV. 安全 | テストネットのみ、秘密の置き場所は原則どおり、署名前の照合（FR-016）、ログに秘密・署名・本文を出さない（FR-025）、PR の CI に公開網の鍵なし | PASS |
| V. From Scratch | 事前検証（45・59）と devcon8-workshop は参照のみ。README に新規・再利用・AI 利用の境界を書くタスクを置く | PASS |
| VI. 時間と削る順番 | 実装順は実装計画の 1→4。後回しは 追加記事 → 演出 → ブラウザ内の新規決済 | PASS |

Phase 1 の設計後に再確認：data-model・contracts・quickstart は上の判定を変えない。**PASS**。

## Project Structure

### Documentation (this feature)

```text
specs/001-verified-line-purchase/
├── plan.md              # この文書
├── research.md          # Phase 0
├── data-model.md        # Phase 1
├── quickstart.md        # Phase 1（完成の判定 S1・S2 を含む検証手順）
├── contracts/
│   ├── backend.yaml     # API（x402 リソースサーバー）の契約案
│   ├── mcp.yaml         # 販売 MCP・買い手 MCP のツール契約案
│   └── ens-records.md   # ENS の記録と ERC-8004 の結び付けの契約
├── checklists/requirements.md
└── tasks.md             # /speckit-tasks で作成
```

### Source Code (repository root)

```text
apps/
  web/            # Vite + React。一覧・詳細・投稿・版別閲覧・名前の解決（Vercel）
    src/{articles,author,receipt,resolve}/
  api/            # Hono Worker。投稿・検索・402・精算・購入権・読み直し（D1・R2）
    wrangler.jsonc, migrations/, src/{worker,articles,payments,receipts,storage}/
  seller-mcp/     # McpAgent Worker。get_preview・ask_scope・get_quote（/mcp）
    wrangler.jsonc, src/{worker,tools}/
  buyer-mcp/      # stdio MCP（開発者の PC）。照合・判断・解決・署名・支出履歴
    src/{stdio,discovery,decision,wallet,ledger}/
packages/
  openapi/        # @fetchdog/openapi：backend.yaml・mcp.yaml → generated/*.d.ts
  shared/         # @fetchdog/shared：ENS・ERC-7930・coinType・Mirror Node の読み取り、Zod スキーマ
scripts/          # publish-version.ts、register-seller.ts、check-receipt.ts、smoke-live.ts
tests/            # unit/、integration/、postman/
evaluation/       # （範囲外。別 feature）
docs/demo/        # 一枚図、収録台本、取引リンク、提出原稿
.github/workflows/ci.yml, smoke-live.yml
```

**Structure Decision**: 実装計画の「提出リポジトリの構成」を採用し、ENS・Mirror Node の読み取りと
Zod スキーマを `packages/shared` に置く（API・販売 MCP・買い手 MCP・Web・CLI の 5 か所で使うため。
重複は jscpd のゲートに掛かる）。パッケージ名は `@fetchdog/*` に揃える。

## Complexity Tracking

違反なし。
