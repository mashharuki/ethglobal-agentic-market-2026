# プロジェクト概要（2026-12-04 時点）

- プロダクト名: **FetchDog**（2026-12-04 に Haruki が決定）。企画名「その一行を確かめた人に、AIが払う」はキャッチコピーとして残る。
- ENS の親の名前は新しく取り直す（事前検証の sealedmkt-spike01.eth は使わない）。形は `<著者>.<親>.eth`（spec FR-026）。親の具体名は T041 の前に確認する。

- リポジトリ: mashharuki/ethglobal-agentic-market-2026（main）。パッケージマネージャは pnpm 10.33.0（pnpm-workspace: apps/*, packages/*）。
- 目的: エラーで困った開発者の AI が、記事の検証条件と手元コードを照合して「買う／聞き返す／見送る／無料で答える」を決め、買うときは著者へ x402（Hedera）で払う。著者は ENSv2 の名前で見つかる。本命賞は ENS、目標は Finalist。
- 提出: 公式締切 2026-12-06 12:00 EST（JST 12/7 02:00）、内部目標 12/6 23:00 JST。From Scratch トラック。
- 成果物 D1〜D5: 動画 / ENS動画+ライブデモ / スライド / 公開ソース / 提出文面。すべての作業はどれかのためと言えること。
- 完成の判定: 同じ二記事での二回の実演（買う → 相談内容だけ変えて見送り・支出ゼロ）。

## 正本（読むだけ・書き換えない）
- 企画の骨子 66 / 検証記録 64: /Users/harukikondo/Documents/Obsidian_Vault/02_idea/20261127_ethglobal_agentic_markets/
- 実装計画: /Users/harukikondo/Documents/Obsidian_Vault/12_hackathon_judge/cases/agentic-markets-2026/technical-blog/implementation-plan.md
- 大会ルール: .claude/rules/ehtglobal.md
- constitution: .specify/memory/constitution.md（v1.1.0、作成済み）

## 構成（スキャフォールドのみ。中身はほぼ空）
- apps/web: Vite + React（技術ブログ UI、Vercel）
- apps/api: Hono on Cloudflare Workers（x402 リソースサーバー、D1/R2）
- apps/seller-mcp: 販売 MCP（Workers）
- apps/buyer-mcp: 買い手の stdio MCP（Workers 設定は削除済み、ローカル）
- packages/openapi, packages/shared: package.json のみ
- 予定: scripts/, tests/, evaluation/, docs/demo/（未作成）
- specs/001-verified-line-purchase/: spec/plan/research/data-model/quickstart/tasks と contracts/(backend.yaml, mcp.yaml, ens-records.md)
