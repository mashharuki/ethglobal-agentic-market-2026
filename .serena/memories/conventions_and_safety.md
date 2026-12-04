# 作業の決まりと安全（AGENTS.md・~/git/AGENTS.md の要約。詳細は原本）

- 言語: 会話・ドキュメントは日本語、識別子は英語、コミットメッセージは英語（Conventional Commits）。
- Spec Kit の流れ: specify → plan → tasks → implement。大会ルールにより spec・プロンプト・計画成果物はリポジトリに含める。
- こまめにコミット（巨大な単一コミットは失格の恐れ）。README に AI の利用箇所と、新規実装／再利用の区別を書く。
- コミットは依頼があったときのみ。push・PR・デプロイ・ENS/HCS 書き込み等の公開操作は実行前に確認（push は実行コマンドを提示するだけ）。
- 依存関係の追加・変更は「何を・なぜ・どの版で」を示して承認後。ロックファイルは手編集しない。
- .env・鍵・secrets は読まない/出さない/コミットしない。テスト専用の鍵のみ使う。PR の CI で公開網の支払鍵を使わない。
- 狙わない賞の統合は足さない（Hedera 3賞・Uniswap・Tachi・Bloxchain）。
- 64 のスパイクコードは参照のみ。提出リポジトリでは新規に書く。
- 資料の食い違いは推測で埋めず「未確認」と書く。

## 落とし穴（抜粋）
- Sepolia ENSv2 は `text(bytes32,…)` 直呼びが revert → `resolve(name, data)` で読む。
- coinType は `0x80000000n | BigInt(chainId)`（BigInt で計算）。
- 払う側・受け取る側とも USDC を関連付ける。`.env.example` の `0.0.1234` は他人宛て。
- Hedera の読み取りは Mirror Node。時刻比較は consensus_timestamp。
- `@x402/hono` は処理後に確定。Workers にファイルは無い（D1/R2）。HCS 書き込みは手元 CLI。
- 口座・agentId・名前などの値は更新されている。値は書かず 66 の参照索引と実装計画を見る。
