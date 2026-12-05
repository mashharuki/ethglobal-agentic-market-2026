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
- 2026-12-05 時点で、`apps/`（api・buyer-mcp・seller-mcp・web）、`packages/`（openapi・shared）、`scripts/`、`tests/`、`specs/001-verified-line-purchase`、`.specify/`（constitution v1.1.0）、`.github/workflows/ci.yml` がある。API と販売 MCP は Cloudflare Workers に、Web は Vercel に公開済みで、実際の購入（S1）と払わずに読み直す操作（S5）を公開環境で通した記録が `docs/demo/test-log.md` にある。進み具合は `specs/001-verified-line-purchase/tasks.md` の完了マークが正。
- 提出期限は 66 と ehtglobal.md で表記が違う（日本時間 12/7 02:00 ／ 12/6 12:00 EST）。公式ページで最終確認する。

## 2. 構成（実装計画の「アプリの境界」。`evaluation/` だけは存在しない（比較実験は別の feature で、この提出の範囲外））

| パス | 役割 |
|---|---|
| `apps/web` | 技術ブログ。記事の一覧・詳細・投稿・購入者の版別閲覧（Vercel） |
| `apps/api` | Hono の API 兼 x402 リソースサーバー。検証・精算・購入権・本文返却（Cloudflare Workers、D1・R2） |
| `apps/seller-mcp` | 販売 MCP（`/mcp`）。プレビューと条件の質問に答える（Cloudflare Workers） |
| `apps/buyer-mcp` | 買い手の stdio MCP。手元のコードと照合し、ローカル鍵で署名（開発者の PC） |
| `packages/openapi` | `backend.yaml`・`mcp.yaml` と、そこから生成する型。各 app はここから型を import する |
| `scripts/` | 公開環境の操作と確認：`register-seller`、`update-erc8004`、`grant-eac`、`ingest-article`、`publish-version`、`associate-token`、`smoke-live`、`check-extraction`、`seed-fixture`（共通部品は `scripts/lib/`） |
| `tests/` ・ `docs/demo/` | 単体・結合・Postman ／ デモの入力（`docs/demo/inputs/`）・記事の原稿・実行記録（`test-log.md`）・台本・提出原稿 |

## 3. よく使うコマンド

2026-12-05 に実行して確かめたもの。ローカルの Node は 24 でも動くが、CI と `.nvmrc` は 26.13.1。

| 目的 | コマンド | 状態 |
|---|---|---|
| インストール | `pnpm install`（pnpm 10） | 確認済み |
| 型の生成 | `pnpm generate`（`packages/openapi` の yaml → `generated/*.d.ts`。生成物はコミットする） | 確認済み |
| **全ゲート（「完了」の条件）** | `pnpm check`：型の再生成で差分ゼロ → 型検査 → `biome ci` → Knip → jscpd → Vitest → `vite build` → Wrangler dry-run ×2 → Newman（9 項目） | 確認済み。1 つでも落ちたら「完了」と言わない |
| 個別 | `pnpm typecheck`、`pnpm lint`（`lint:fix` で整形）、`pnpm knip`、`pnpm jscpd`、`pnpm test`、`pnpm build`、`pnpm dryrun`、`pnpm newman` | 確認済み |
| ローカルの開発 | API・販売 MCP は `pnpm api dev`・`pnpm seller-mcp dev`（`wrangler dev`）、Web は `pnpm web dev`（Vite）、買い手の MCP は `node apps/buyer-mcp/src/stdio.ts` | 確認済み |
| ローカルの記事の投入 | `pnpm seed:fixture` | 確認済み |
| 公開環境の操作（すべて**公開環境に触れる。実行前にユーザーへ確認**。既定は読み取りとシミュレーション、書き込みは `--execute`） | `scripts/register-seller.ts`（ENS の名前と記録）、`update-erc8004.ts`、`grant-eac.ts`、`ingest-article.ts`、`publish-version.ts`、`associate-token.ts` | 確認済み |
| 公開網の疎通 | `node scripts/smoke-live.ts`（署名の直前まで）、`--execute`（0.01 テスト USDC を払う）、`--redeem <取引 ID>`（払わずに読み直す） | 確認済み |
| 公開網のシナリオ（S2・S3・S7） | `node scripts/live-scenarios.ts consult <build error\|input A\|input B\|runtime error\|all>`（`claude` が要る。署名 0・支出 0）、`stale-payee`（旧い受け取り先で署名 0）、`concurrent --execute`（同時購入で送金 1 回。0.01 を払う） | 確認済み（`consult`・`stale-payee`・`concurrent` の実機の結果は `docs/demo/test-log.md`） |
| 抜き出しの再現性（SC-009） | `node scripts/check-extraction.ts --execute`（`claude -p` を呼ぶので `pnpm check` には入れない） | 確認済み |
| デプロイ | `cd apps/api && pnpm exec wrangler deploy --minify`、`apps/seller-mcp` も同様。Web は GitHub 連携の Vercel（`main` への push で反映、`VITE_*` はビルド時に埋まる） | 確認済み（**公開環境の変更。ユーザーが明示したときだけ**） |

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
- `@x402/hono` は処理の**後**に確定する。処理が例外か 400 以上を返したときだけ止まる。このリポジトリでは使わず、`@x402/core` の部品で順序（検証 → 本文の準備とハッシュ照合 → 復旧情報の保存 → 精算 → 購入権の記録）を自前で組んだ。
- Workers にはファイルが無い。台帳と版は D1・R2 に置く。HCS への書き込みは手元の CLI で行い、Worker は Mirror Node を読むだけにする。
- 署名の確認は ECDSA の口座だけ対応。
- 口座・agentId・名前などの値は更新されている（受け取り先の変更、提出用 ENS サブネームの買い直し）。値はコードやこのファイルに書かず、66 の参照索引と実装計画を見る。

- （実装で確かめた）Workers の `fetch` は、オブジェクトのメソッドとして呼ぶと `Illegal invocation` になる。ラッパーで呼ぶ。
- （実装で確かめた）Sepolia の ENSv2 の実機の ABI は ens-contracts-v2 の main より古い（`setText(bytes,string,string)`、`setAddress`、`initialize((address,uint256)[],bytes[])`）。ABI は実機のバイトコードと検証済みソースで裏取りする（`specs/001-verified-line-purchase/research.md` の R-17）。
- （実装で確かめた）viem の `writeContract` に「アドレス」のアカウントを渡すと `eth_sendTransaction`（ノードに署名させる）になり、公開 RPC に拒否される。ローカルのアカウントを渡す。
- （実装で確かめた）Hedera の ECDSA 署名は、メッセージの keccak256 に対する 64 バイトの r||s（復元用の値なし）。secp256k1 は Workers の WebCrypto にない（R-19）。
- （実装で確かめた）`LocalFacts` の「権限が添付されているか」は記事に依存する判断で、抜き出しからは分からない。添付された権限の関数名の一覧を写し、照合は規則が行う（R-18）。
- （実装で確かめた）エラーの出力や URL に RPC のキーが入りうる。スクリプトのエラー出力は `scripts/lib/safe-error.ts` を通す。

## 参考資料の読み方

- Please read https://docs.ens.domains/llms.txt to learn about ENS,then help me integrate ENS name resolution into my application.
- Read https://ethskills.com/SKILL.md and follow it before writing Solidity or shipping anything onchain.
