# AGENTS.md

どのセッションでも作業の仕方を同じにするための決まり。迷ったら、まずここと下の正本を見る。

## 1. このリポジトリ

ETHGlobal Agentic Markets 2026 への提出物「その一行を確かめた人に、AIが払う」。エラーで困った開発者の AI が、記事の著者が書いた検証条件と手元のコードを照合し、買う・聞き返す・見送るを決める。買うときは、実験をした著者へ x402（Hedera）で払う。著者は ENSv2 の名前で見つかる。本命の賞は ENS、目標は Finalist。内部の提出目標は 2026-12-06 23:00 JST。

| 何 | 場所 |
|---|---|
| 仕様の正本（企画の骨子 66） | `/Users/harukikondo/Documents/Obsidian_Vault/02_idea/20261127_ethglobal_agentic_markets/66_企画の骨子_その一行を確かめた人にAIが払う.md` |
| 実装計画 | `/Users/harukikondo/Documents/Obsidian_Vault/12_hackathon_judge/cases/agentic-markets-2026/technical-blog/implementation-plan.md` |
| 事前検証の記録 64 | `/Users/harukikondo/Documents/Obsidian_Vault/02_idea/20261127_ethglobal_agentic_markets/64_検証済みの部品と手順.md` |
| 大会ルール・賞の要件 | `.claude/rules/ehtglobal.md`（公式ページと食い違えば公式が正しい） |
| Spec Kit の constitution | `.specify/memory/constitution.md`（v1.1.0、2026-12-04 承認。Spec Kit の plan/spec/tasks は実行時にこれを読む） |

- **仕様で迷ったら正本 66 が優先。** 中身はここに書き写さない。
- 2026-12-05 時点のリポジトリには、`apps/`（api・buyer-mcp・seller-mcp・web）、`packages/`（openapi・shared）、`tests/`、`specs/001-verified-line-purchase`、`.specify/`、`package.json` がある。`AGENTS.md`（このファイル）と、これを指す `CLAUDE.md` もある。中身の完成度は未確認。
- 提出期限は 66 と ehtglobal.md で表記が違う（日本時間 12/7 02:00 ／ 12/6 12:00 EST）。公式ページで最終確認する。

## 2. 構成（実装計画の「アプリの境界」。2026-12-05 時点で `apps/*`・`packages/openapi`・`packages/shared`・`tests/` は存在する。`scripts/`・`evaluation/` は未確認）

| パス | 役割 |
|---|---|
| `apps/web` | 技術ブログ。記事の一覧・詳細・投稿・購入者の版別閲覧（Vercel） |
| `apps/api` | Hono の API 兼 x402 リソースサーバー。検証・精算・購入権・本文返却（Cloudflare Workers、D1・R2） |
| `apps/seller-mcp` | 販売 MCP（`/mcp`）。プレビューと条件の質問に答える（Cloudflare Workers） |
| `apps/buyer-mcp` | 買い手の stdio MCP。手元のコードと照合し、ローカル鍵で署名（開発者の PC） |
| `packages/openapi` | `backend.yaml`・`mcp.yaml` と、そこから生成する型。各 app はここから型を import する |
| `scripts/` | `publish-version`、`register-seller`、`check-receipt`、`smoke-live` |
| `tests/` ・ `evaluation/` ・ `docs/demo/` | 単体・結合・Postman ／ 比較実験の入力と結果 ／ 動画台本・提出原稿 |

## 3. よく使うコマンド

**動作を確かめたものは、まだ1つも無い**（コードは存在するが、このファイルを直した時点でコマンドを実行して確かめていない）。実装計画に書かれた予定だけを挙げる。確かめたら、この表を更新して「未確認」を外す。

| 目的 | コマンド（予定） | 状態 |
|---|---|---|
| インストール | `pnpm install`（pnpm 10、Node 26.x） | 未確認 |
| 型の生成 | `pnpm --filter @fetchdog/openapi generate` | 未確認 |
| 開発サーバー | 未定（web は Vite、Worker は `wrangler dev`） | 未確認 |
| 型検査 | 未定 | 未確認 |
| lint | `biome ci .`（ほかに Knip・jscpd） | 未確認 |
| テスト | Vitest、Newman（Postman）、公開疎通は `smoke-live` | 未確認 |
| デプロイ | 各 Worker を別の Wrangler 設定で deploy、web は Vercel | 未確認 |

64 のスパイク（`s6`、`test:live`、`publish:version` など）のコードは**参照のみ**。提出リポジトリでは新規に書く（From Scratch）。

## 4. 作業の決まり

- **Spec Kit の流れで進める：specify → plan → tasks → implement。** `.specify/`（constitution v1.1.0 を含む）は初期化済み。`.claude/commands/kiro/` もあるが、Spec Kit との関係は未確認。
- **各作業は、正本 66 の成果物 D1〜D5 のどれのためかを言える単位にする。** D1 Finalist 動画、D2 ENS 動画＋ライブデモ、D3 スライド、D4 公開ソース、D5 提出文面。
- **完成の判定**は、実装計画の「同じ二記事での二回の実演」（買う ／ エラーだけ変えて見送り・支出ゼロ）。
- **言語**：会話とドキュメントは日本語。コードの識別子は英語。コミットメッセージは英語（Conventional Commits）。
- **完了の条件**：型検査・lint・テストが通ってから「完了」と言う。通していないときは、何を確かめていないかを書く。
- **大会ルール（`.claude/rules/ehtglobal.md`）**
  - こまめにコミットする。巨大な単一コミットは失格の可能性がある。
  - spec・プロンプト・計画の成果物は、すべてリポジトリに含める。
  - AI をどこで使ったかを README に書く。新規実装と再利用（ライブラリ・スパイク参照）を分けて書く。
  - 狙わない賞の統合は足さない（Hedera 3賞・Uniswap・Tachi・Bloxchain）。
- 分からないこと・資料同士の食い違いは、推測で埋めずに「未確認」と書くか質問する。

## 5. 触ってはいけないもの・安全

- `.env`・鍵・`secrets/` は読まない・出力しない・コミットしない（`.claude/settings.json` の deny と同じ）。`.env.example` に鍵を書かない。
- 使うのはテスト専用の鍵だけ。普段使いのウォレットは使わない。鍵や秘密の値はチャットに貼らない。
- Obsidian の正本（上の絶対パス）は**読むだけ**。書き換えない。
- 本番・公開環境の設定（Worker のデプロイ先、ENS の記録、HCS への書き込み）は、確認を取ってから変える。HCS の運用鍵は Worker に置かない。
- PR の CI で、公開網の支払鍵を使わない。
- `.claude/settings.json` の `allow` に `Bash(rm -rf:*)` が入っている。削除は対象を確かめてから行う。
- セキュリティの一般則は `.claude/rules/security.md`（外部入力は zod で検証、秘密をログに出さない、など）。

## 6. 落とし穴（このリポジトリに関係するものだけ。全部は元の場所を見る）

元：64 `/Users/harukikondo/Documents/Obsidian_Vault/02_idea/20261127_ethglobal_agentic_markets/64_検証済みの部品と手順.md`、66 の「11. 参照索引」の「実装でつまずきやすい点」。

- Sepolia の ENSv2 は古い版。`text(bytes32,…)` を直接呼ぶと revert する。`resolve(name, data)` で読む。
- coinType は `0x80000000n | BigInt(chainId)` と BigInt で計算する。JavaScript の数で計算すると負になる。
- 払う側と受け取る側の両方を USDC に関連付ける。しないと払う前に止まる。
- `.env.example` の受け取り先 `0.0.1234` のままだと他人に払ってしまう。
- Hedera のノードが混むと `BUSY`。読み取りは Mirror Node で行う。トークン残高は `/accounts/{id}/tokens?token.id=`。
- 取引 ID の時刻は確定時刻ではない。前後は `consensus_timestamp` で比べる。
- `@x402/hono` は処理の**後**に確定する。処理が例外か 400 以上を返したときだけ止まる。
- Workers にはファイルが無い。台帳と版は D1・R2 に置く。HCS への書き込みは手元の CLI で行い、Worker は Mirror Node を読むだけにする。
- 署名の確認は ECDSA の口座だけ対応。
- 口座・agentId・名前などの値は更新されている（受け取り先の変更、提出用 ENS サブネームの買い直し）。値はコードやこのファイルに書かず、66 の参照索引と実装計画を見る。

## 参考資料の読み方

- Please read https://docs.ens.domains/llms.txt to learn about ENS,then help me integrate ENS name resolution into my application.
- Read https://ethskills.com/SKILL.md and follow it before writing Solidity or shipping anything onchain.
