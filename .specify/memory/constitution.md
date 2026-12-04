<!--
Sync Impact Report
- Version change: 1.0.0 → 1.1.0
- Modified principles:
  - III. 品質の最低線：必須ゲートを 3 項目から 9 項目に拡大（MINOR、要件の実質的な拡大）
  - IV. 安全：デプロイ先の秘密（Wrangler secret・Vercel の環境変数）を .env の例外として明記
- Added sections: なし
- Removed sections: なし
- Templates requiring updates: なし（plan/spec/tasks テンプレートは実行時にこのファイルを読む）
- Follow-up TODOs: なし（QUALITY_GATE・DEPLOY_SECRETS は 2026-12-04 に Haruki が決定）
-->

# その一行を確かめた人に、AIが払う Constitution

ETHGlobal Agentic Markets 2026 の提出リポジトリで、何を作るかが変わっても変えない原則。
仕様の中身はここに書かない。中身は「正本と優先順位」の節に挙げた資料を読む。

## Core Principles

### I. ゴールと完成の判定

- 目標は ETHGlobal の Finalist。本命のスポンサー賞は ENS（Best Integration of AI Agents
  with ENSv2）。
- 完成の判定は、実装計画の冒頭にある「同じ二記事を使った二回の実演」だけで行う。
  一回目は買って著者へ払い、二回目は相談内容だけを変えて見送り、署名も支出もゼロになる。
  合格条件の細部は実装計画を正とし、ここに書き写さない。
- すべての spec・plan・task は、正本 66 の「2. 成果物」の D1〜D5 のどれの、どの項目のための
  ものかを言えなければならない。言えない作業は範囲外とみなす。
- ENS の必須条件（飾りでない、Sepolia で登録・解決、値の決め打ちなし、動くライブデモのリンク）
  を満たさない変更は、ほかの成果が上がっても採らない。

理由：1人・3日の作業では、判定が一つに決まっていないと作業が広がり、提出に間に合わない。

### II. 範囲の内と外

- 作るものの境界は、実装計画の「アプリの境界と技術スタック」と「提出リポジトリの構成」に従う。
  新しいアプリやサービスを足すときは、先にこの constitution を改訂する。
- 作らないもの（MUST NOT）：
  - 狙わない賞のための統合：Hedera の 3 賞（Most Profitable Agent、Smartest DeFi Agent、
    Built on Hedera）、Bloxchain、Uniswap、Tachi。理由は正本 66 の「8. 狙う賞と条件」
  - 払った後の返金・取り消しの仕組み（「買う前に見送る」側に立つ）
  - ファシリテーターの自営、Arc 向けの設定
  - 公開の販売 MCP にウォレット・予算・署名の操作を載せること。支払いは開発者の PC で行う
- Hedera は賞を狙わないが、支払い・身元（ERC-8004）・版の記録（HCS）の土台として使う。
- 受け取り先・窓口・決済通貨はコードに書かず、毎回 ENS から引く。

理由：ENS の賞の必須条件と、正本で決めた「狙わない賞」を守るため。

### III. 品質の最低線（NON-NEGOTIABLE）

- 「完了」と言ってよいのは、次のすべてが通ったときだけ（実装計画の CI と同じ項目）：
  1. `packages/openapi` の型の再生成で差分ゼロ
  2. TypeScript の型検査
  3. `biome ci .`（書き換えなしの lint）
  4. Knip（未使用のファイル・export・依存なし）
  5. jscpd（重複が許容値を超えない。許容値は初回の結果を見て決め、以降は増やさない）
  6. Vitest のテスト
  7. Vite の build（`apps/web`）
  8. 両 Worker（`apps/api`・`apps/seller-mcp`）の Wrangler dry-run
  9. Newman（Postman）による API の結合テスト
- まだ存在しないパッケージ・設定の項目は、それができた時点から必須になる。
- 通していない項目があるときは「完了」と言わず、何を確かめていないかを書く。
- 失敗したゲートを無効化・除外・許容値の引き上げで通さない。原因を直す。
- 依存は lockfile で固定し、CI は frozen lockfile で動かす。
- 外部入力はシステムの境界で Zod で検証する。型は `packages/openapi` の YAML から生成したものを
  使い、手で同じ型を書かない。
理由：AI を全面的に使って実装するため、ビルドの失敗・型の崩れ・未使用コード・重複に
すぐ気づける仕組みを、人の目ではなく機械で持つ。審査ではライブデモとソースの両方を見られる。

### IV. 安全（鍵・秘密・ネットワーク）

- 鍵と秘密の値は `.env` だけに置く。`.env` はコミットしない。例外はデプロイ先の秘密の置き場所で、
  Cloudflare Workers の Wrangler secret と Vercel の環境変数だけを認める。`wrangler.jsonc` の
  `vars` や `vercel.json` など、コミットされるファイルには秘密を書かない。`.env.example` に実際の値を
  書かない（受け取り先の例 `0.0.1234` のような、そのまま使うと他人に払う値も書かない）。
- 鍵・秘密・支払いの署名・有料本文・買い手のコードを、ログ・エラーメッセージ・テストの出力・
  コミット・チャットに出さない。
- 使うネットワークはテストネットだけ：Ethereum Sepolia（ENS・ERC-8004）と Hedera Testnet
  （x402・HCS・ERC-8004・Mirror Node）。Mainnet へのデプロイ・書き込み・送金はしない
  （ENS の Mainnet 加点は取りに行かない）。
- 使う鍵はテスト専用だけ。普段使いのウォレットは使わない。役割ごとに鍵を分ける。
- PR の CI で公開網の支払鍵を使わない。実送金の疎通確認は手動のジョブか買い手の PC で行う。
- 受け取り先・通貨・金額・記事版のどれかが食い違えば、署名の前に止めて理由を返す。
- HCS へ書き込む鍵は Workers に置かない。Workers は Mirror Node を読むだけにする。

理由：一度コミットやログに出た秘密は取り消せない。テストネットに限れば、誤りの損害は限られる。

### V. From Scratch

- このプロジェクトは Classic Track（From Scratch）。事前検証のコード（正本のフォルダの
  `45_hedera_usdc`、`59_blox_ens_spike` ほか、64 の「6. コード資産の目録」にあるもの）は、
  手順・数字・落とし穴を読むためだけに使い、コードをコピーしない。
- 外部の参照コード（実装計画が挙げる devcon8-workshop の参照コミットなど）も、型を学ぶだけにして
  業務コードは新規に書く。
- README に次を書く：何を新規に書いたか、何を再利用したか（ライブラリ・参照コミット）、
  事前検証と大会期間中の差分、AI ツールをどこでどう使ったか。
- spec・plan・tasks・プロンプトなど、Spec Kit の成果物はすべてリポジトリに含める。
- コミットは小さく、こまめに分ける。巨大な単一コミットにしない。

理由：大会のルール。違反は Finalist とパートナー賞の対象外になりうる。

### VI. 時間と削る順番

- 内部の提出目標：2026-12-06 23:00 JST。提出の締め切り：2026-12-07 02:00 JST
  （12/6 12:00 EST）。最後の 3 時間は提出作業のために空けておく。
- 遅れたときは、実装計画の「4．比較して提出する」の末尾のとおりに削る。後回しにする順番は、
  追加の記事 → 演出 → ブラウザ内の新規決済。
- 削らずに守るもの：公開ライブデモ、実際の送金、見送り、投稿と版別の再取得、動画の収録時間。
- 守るものを削らないと間に合わないと分かったら、その時点で作業を止めて相談する。

理由：締め切りは延びない。削る順番を先に決めておけば、迷う時間を使わずに済む。

## 正本と優先順位

| 何 | 場所 |
|---|---|
| 企画・仕様の正本（66） | `/Users/harukikondo/Documents/Obsidian_Vault/02_idea/20261127_ethglobal_agentic_markets/66_企画の骨子_その一行を確かめた人にAIが払う.md` |
| 実装計画 | `/Users/harukikondo/Documents/Obsidian_Vault/12_hackathon_judge/cases/agentic-markets-2026/technical-blog/implementation-plan.md` |
| 成果物と締め切り | 正本 66 の「2. 成果物（何を出せば終わりか）」 |
| 事前検証の記録（64） | 正本と同じフォルダの `64_検証済みの部品と手順.md`、正本 66 の「11. 参照索引」 |
| 大会ルール・賞の要件 | `.claude/rules/ehtglobal.md`（公式ページと食い違えば公式が正しい） |

- 正本のフォルダ（Obsidian）はリポジトリの外にある。読むだけで、書き換えない。
- 仕様で迷ったら正本 66 を優先する。実装の順番と合格条件は実装計画を優先する。
- 資料同士が食い違うとき、どれにも書いていないときは、推測で埋めずに質問するか「未確認」と書く。
- 口座・agentId・ENS 名などの値は、コードやこのファイルに書かず、正本の参照索引と実装計画を見る。

## 開発の流れと完了の確認

- Spec Kit の流れで進める：specify → (clarify) → plan → tasks → implement。
  plan では「Constitution Check」で I〜VI への適合を確かめ、外れるなら理由を書く。
- 会話とドキュメントは日本語、コードの識別子とコミットメッセージは英語（Conventional Commits）。
- 公開環境（Worker のデプロイ先、ENS の記録、HCS への書き込み）を変える操作は、確認を取ってから行う。

## Governance

- この constitution は、リポジトリ内のほかの作業の決まり（AGENTS.md・CLAUDE.md・`.claude/rules/`）
  より優先する。ただし大会の公式ルールには従う。
- 改訂するときは、変更の理由、影響する spec・plan・task を書き、Haruki の承認を得てから反映する。
- 版の付け方：原則の削除や意味の変更は MAJOR、原則や節の追加は MINOR、言い回しの修正は PATCH。
- spec・plan・tasks のレビューでは、この constitution への適合を確かめる。

**Version**: 1.1.0 | **Ratified**: 2026-12-04 | **Last Amended**: 2026-12-04
