# FetchDog

アウトプットの安売りはもうやめよう。FetchDog では、買い手のAIが技術記事の無料の抜粋を読み、読者の相談に答えられるかを判断します。詳しい手順が必要なら、著者のENS名と価格を確かめてその版を購入し、回答の根拠になる一行を返します。

## 普通のMarkdownを売る

著者が書くのは題名・最大5個のトピック・本文。本文から提案された1〜2行を無料で公開し、選択範囲で差し替えられます。価格の初期値は0.01テストUSDCです。既存の検証条件付き記事はそのまま使えます。改訂時には新しい版だけを抜粋形式にできます。

買い手AIは読者の目的と公開抜粋を読み、無料で回答・一問だけ確認・購入・見送りを選びます。購入時は根拠の原文と予算を買い手MCPが照合します。購入後は本文から選んだ一行を `cite_purchase` で検証します。[買い手への指示](docs/demo/buyer-prompt.md)・[仕様](specs/002-excerpt-purchase/spec.md)

## デモとデータの流れ

![FetchDog の購入・見送りのアニメーション。同じ 2 記事に対して、実行時エラーでは購入し、ビルドエラーでは支払い署名も支出も 0 で終了する。](docs/images/fetchdog-flow.gif)

アニメーションは設計上の流れを示しています。[操作できる概要図の HTML](docs/images/fetchdog-flow.html) をブラウザで開くと、二つのケースを切り替え、一手ずつ確認できます。

English: [Animated walkthrough](docs/images/fetchdog-flow-en.gif) · [Interactive walkthrough](docs/images/fetchdog-flow-en.html)

- **購入**。手元のエラーが記事の検証条件に一致。著者の ENS 名から販売窓口、受取先、資産を解決し、身元と支払い要求を照合してから Hedera Testnet で x402 決済します。決済後に、本文の一行・記事の版・取引を示します。
- **見送り**。記事・版・価格・予算はそのまま、エラーだけをビルドエラーに変更。記事が扱う実行時の条件から外れるため、支払い署名 0 回、支出 0 で終わります。
- **Claude Codeとの接続**。メニューの「AIで接続」で15分間の予算を承認します。公開の買い手MCPには検索語や照合に必要な事実を渡します。開いたままのブラウザーが購入依頼を受け取り、Privyで署名して結果をClaude Codeに返します。

[仕様](specs/001-verified-line-purchase/spec.md) · [デモ記事の原稿](docs/demo/articles/README.md)

## 動かして確かめる（すべてテストネット）

| 見るもの | 場所 |
|---|---|
| ライブデモ（ログイン不要。名前を入れると、買い手が署名の前に確かめる項目を、いまの ENS と登録簿から表示。販売エージェントへの質問、これまでの取引） | https://web-one-orpin-42.vercel.app/ |
| 販売者の名前 | `alice.fetchdog.eth`（Sepolia、ENSv2） |
| 画面から買う | 記事ページの「この記事を買う」。Privy のウォレットで、画面から x402 の支払いまで行える（口座の有効化のボタン付き）。買い手の AI に頼む方法も、同じポップアップにある |
| 画面の言語 | 日本語と英語。右上の「日本語 / EN」で切り替え（`?lang=en` でも指定でき、選んだ言語はブラウザに保存される）。記事の題名・本文は、著者が書いた言語のまま |
| 実際の購入の記録 | [`docs/demo/test-log.md`](docs/demo/test-log.md)（払う → 本文 → 引用の確認 → 二重購入の拒否 → 払わずに読み直す） |
| **自分の AI（Claude Code・Codex）で動かす** | [自分の AI で試す](#自分の-ai-で試す-claude-codecodex)（Claude Codeから公開MCPに接続する手順と、手元でMCPを動かす手順） |
| 仕様・計画・タスク・判断の記録 | [`specs/001-verified-line-purchase/`](specs/001-verified-line-purchase/) |

## 仕組み

1. **著者が名前を持つ。** `alice.fetchdog.eth` に、販売の窓口・受け取り先・受け取る資産・エージェントの身元（ERC-8004）を ENS の記録として置く。窓口と価格の記録だけは、EAC で著者に委ねられる。
2. **記事の版を固定する。** 公開した版ごとに本文の SHA-256 を、Hedera の Consensus Service（HCS）に記録する。記録を Mirror Node で読み戻して一致するまで、その版は売れない。
3. **買い手の AI が判断する。** 公開抜粋がある記事では、AIが読者の目的、引用できる根拠、まだ必要な手順を示す。従来の検証記事では、手元で抽出した事実を記事の条件と照合する。どちらも無料で回答・一問だけ確認・購入・見送りの4通りがある。
4. **払う前に確かめる。** 名前から引いた受け取り先、登録簿の財布、402 の宛先が同じ口座か、資産とネットワークが宣言どおりか、払う側と受け取る側が USDC に関連付け済みか、予算内か。1 つでも違えば、署名せずに止まる。
5. **1 回だけ払う（x402、Hedera Testnet、0.01 テスト USDC）。** 本文を準備してハッシュを照合してから精算し、確認してから本文を返す。同じ買い手・同じ版の同時購入でも、送金は 1 回。
6. **一行を引用する。** 引用は、受け取った版の本文に実在する行で、HCS の記録とも一致するときだけ示す。
7. **払わずに読み直す。** 切断された買い手や、版が増えた後の買い手は、取引と自分の鍵の署名（一度きりの nonce つき）で、買った版を取り戻せる。


## 構成図

![システム構成。買い手の PC、ENSv2、Cloudflare Workers、Hedera、決済の関係](docs/images/system-architecture.png)

![ENS の名前から販売者を確かめる流れ](docs/images/ens-discovery.png)

図の元データは [`docs/images/system-architecture.drawio`](docs/images/system-architecture.drawio) と [`docs/images/ens-discovery.drawio`](docs/images/ens-discovery.drawio) です。英語版（審査員向けのスライドで使用）は [`docs/images/system-architecture-en.drawio`](docs/images/system-architecture-en.drawio)・[`docs/images/ens-discovery-en.drawio`](docs/images/ens-discovery-en.drawio) と、同名の PNG です。

## 提出用の名前・コントラクト・取引（すべてテストネット）

### ENS（Ethereum Sepolia、ENSv2）

| 項目 | 値 |
|---|---|
| 親の名前 | `fetchdog.eth`（運営が保有、有効期限 2029-12-04） |
| 販売エージェントの名前 | `alice.fetchdog.eth`（親の下のサブネーム。著者はサブネームを足して増やす） |
| 窓口（`agent-endpoint[mcp]`） | `https://fetchdog-seller-mcp.avp-104-106-107-a78.workers.dev/mcp` |
| 受け取り先（`addr`、coinType `0x80000128`） | `0x326e3F24542507f2B8dc251dC7Da529C0C2B5972`（Hedera の `0.0.11723619`） |
| 受け取る資産（`payment-preference`） | Hedera Testnet のテスト USDC（トークン `0.0.429274`） |
| 身元の結び付け | ERC-8004 の agentId `234`（`agent-registration` と `agent-context`） |

名前を作った取引（Sepolia）：

| 作業 | 取引 |
|---|---|
| `fetchdog.eth` の UserRegistry を作成 | [`0x6b9f…3a79`](https://sepolia.etherscan.io/tx/0x6b9f0c171925f0150ae83ddc9079a4175bf71dc147bced662264ace19e9f3a79) |
| 親につなぐ（`setSubregistry`） | [`0x2d79…7b4d`](https://sepolia.etherscan.io/tx/0x2d796fcedba13739c0fc70ef4b4429ba0935d1b6eeaf47c5cddb079e8e6d7b4d) |
| 親を設定（`setParent`） | [`0x36ad…e880`](https://sepolia.etherscan.io/tx/0x36ade9757da3891a1eeb2840990095ddbacbc7da5d7f61b0558df50729d7e880) |
| 専用リゾルバーを作成 | [`0x9043…37c0`](https://sepolia.etherscan.io/tx/0x9043200c12976dc009538aa13b5d35608e1d4b85722f9846ac09546b880037c0) |
| `alice.fetchdog.eth` を登録 | [`0x8284…23e8`](https://sepolia.etherscan.io/tx/0x828b3a4dfa1ce2ccb5d3c2dc8c90e5c0af944439df02b399f8c71bdfe80c23e8) |
| 記録を書く（窓口なし） | [`0x6a67…cb7f`](https://sepolia.etherscan.io/tx/0x6a6717aff365edfcb60498e98dc641282f7758597581dddfca4714b585c5cb7f) |
| 記録を書く（窓口あり） | [`0x90d2…676e`](https://sepolia.etherscan.io/tx/0x90d26d34e806f2d9bcdd11e6d86b0b93ed337bab2f8c0f93d47e62908aaa676e) |

`fetchdog.eth` の取得は ENS アプリ（sepolia.app.ens.domains）で行いました。取得の取引は [`0x7d97…d503`](https://sepolia.etherscan.io/tx/0x7d970b8a58557d4c05f39b8b12cd8c3cde6d22744ceacbd6d612515a2767d503)（2026-12-04 23:15:12 UTC、ETHRegistry の登録イベントから特定。送信は中継のコントラクト経由）です。

使った ENSv2 のコントラクト（Sepolia、[公式の一覧](https://docs.ens.domains/learn/deployments/)）：ETHRegistry `0xd4ebcbbdf463c9c45784603db0ddd499bc44a8b4`、VerifiableFactory `0xda70306c98e97ece36f997a21368e53298572991`、UserRegistryImpl `0x9bd8a88719068d09ecee662f36c0e3856708366a`、PermissionedResolverImpl `0x115eb53f0c60696633855f90b138178fb40b2b2c`、UniversalResolverV2 `0x24e1d8e068620b647ca097f961a61055f4f42d72`。Sepolia の ENSv2 は ens-contracts-v2 の main より古い版で、`setText(bytes,string,string)` など実機の ABI に合わせています（[research R-17](specs/001-verified-line-purchase/research.md)）。

### 身元（Hedera Testnet、ERC-8004）

| 項目 | 値 |
|---|---|
| Identity Registry | `0x8004A818BFB912233c491871b3d84c89A494BD9e`（chain 296） |
| agentId | `234`（所有者・agentWallet は `0x326e…5972`） |
| 登録ファイルの更新（ENS 名） | [`0x5f56…666d`](https://hashscan.io/testnet/transaction/0x5f561da836b2286ecd6a2b656b33f883f84afe010ab9750ca66e49d923f9666d) |
| 登録ファイルの更新（窓口） | [`0x2c33…a61f`](https://hashscan.io/testnet/transaction/0x2c339439341a75eb82e1cbb9d2affe35760e9c99f8bf8a643f052f9b29b2a61f) |

### 版の記録（Hedera Consensus Service）

トピック [`0.0.11737434`](https://hashscan.io/testnet/topic/0.0.11737434)（提出用に新しく作成）に、記事の版ごとの本文ハッシュを記録しています。#1 は `article-1-cancel-nopermission` の版 1、#2 は `article-2-approve-beforereleasetime` の版 1 です。

### 公開環境

| 項目 | URL |
|---|---|
| API（x402 リソースサーバー） | `https://fetchdog-api.avp-104-106-107-a78.workers.dev` |
| 販売 MCP | `https://fetchdog-seller-mcp.avp-104-106-107-a78.workers.dev/mcp` |

### 実際の購入（S1、2026-12-05）

実 ENS から実 402、Hedera Testnet での 0.01 テスト USDC の支払い、本文の受け取り、引用の確認までを通しました。取引は [HashScan](https://hashscan.io/testnet/transaction/0.0.7162784-1796434537-772146580) で確認できます（買い手 `0.0.10236053` から `0.0.11723619` へ 10000）。所要時間と詳細は [`docs/demo/test-log.md`](docs/demo/test-log.md) にあります。

## 自分の AI で試す（Claude Code・Codex）

**Claude CodeとPrivyを使う場合**は[買い手ウォレット](https://web-one-orpin-42.vercel.app/?buyer)で予算を承認し、接続コマンドをコピーする。[残高確認・関連付け・購入の指示例](docs/demo/buyer-prompt.md#公開買い手mcpでprivyを使う)。以下は手元の鍵で動かす場合。

ローカル版では買い手MCPを自分のPCで動かし、手元のテスト鍵で署名します。ブラウザだけで見るなら、上のライブデモ（ログイン不要）で足りる。販売側は公開の HTTP なので、プレビューと質問だけなら URL でつながる。

1. **準備**：リポジトリを clone して `pnpm install`。Hedera Testnet の ECDSA の口座を 1 つ用意し、テスト USDC（`0.0.429274`）に関連付けて、0.02 USDC 以上を入れる（`node scripts/associate-token.ts --key-env <鍵の変数名> --execute`、USDC は Circle の蛇口）。使うのはテスト専用の鍵だけ。
2. **環境変数**：`SEPOLIA_RPC_URL`、`HEDERA_MIRROR_NODE_URL`、`API_BASE_URL`（公開 API の URL）、`BUYER_ACCOUNT_ID`、`BUYER_PRIVATE_KEY` を、シェルに設定する（値はリポジトリに書かない）。
3. **登録**：Claude Code は `.mcp.json`、Codex は `~/.codex/config.toml` の `[mcp_servers.fetchdog-buyer]`。そのまま貼れる例は [`docs/demo/buyer-prompt.md`](docs/demo/buyer-prompt.md)。
4. **指示**：同じファイルの「指示（そのまま貼る）」を貼り、相談（エラー、関連コード、予算 0.01 テスト USDC）を渡す。AI が事実を抜き出し、`assess_article` が `buy`・`skip`・`ask_one`・`answer_free` のどれかを返す。買うのは `buy` のときだけ。
5. **試せる入力**：[`docs/demo/inputs/`](docs/demo/inputs/README.md)（実行時エラーで買う、ビルドエラーで見送る、権限の一覧の有無で聞き返す・無料で答える）。

動作確認の範囲：同じ処理を、`scripts/smoke-live.ts`・`scripts/live-scenarios.ts` で公開環境に対して実行して確かめた（[`docs/demo/test-log.md`](docs/demo/test-log.md)）。**Claude Code・Codex の対話から買い手の MCP を呼ぶ通しは、まだ確かめていない。** 販売 MCP への直接接続は、Codex から `get_preview` を呼んで確かめた（支払いなし）。Claude Code からも公開販売 MCP の `get_quote` で同じ版の見積もりを取得した（支払いなし）。Codex への買い手 MCP の登録は未確認。

## ENS の記録のキー

`<著者>.<親の名前>.eth` のサブネームごとに、専用のリゾルバーへ置く（[`contracts/ens-records.md`](specs/001-verified-line-purchase/contracts/ens-records.md)）。値は上の表の取得名のものを、コードに決め打ちせず、毎回 ENS から引く。

| 記録 | キー・種類 | 誰が書けるか |
|---|---|---|
| 販売の窓口 | text `agent-endpoint[mcp]`（ENSIP-26） | 著者（EAC） |
| 価格の既定値 | text `com.fetchdog.price` | 著者（EAC） |
| 受け取り先 | `addr`、coinType `0x80000128`（ENSIP-11） | 運営のみ |
| 受け取る資産 | data `payment-preference`（ENSIP-31、ERC-7930） | 運営のみ |
| 身元の結び付け | text `agent-registration[<ERC-7930 の登録簿>][<agentId>]`（ENSIP-25） | 運営のみ |
| 身元の登録簿と agentId | text `agent-context`（ENSIP-26、JSON） | 運営のみ |

## セットアップ

このリポジトリを AI から動かす手順は [自分の AI で試す](#自分の-ai-で試す-claude-codecodex)。買い手の MCP は、鍵と手元のコードを外に出さないため、**審査員やほかの人も、自分の PC で動かす**（clone、`pnpm install`、自分の買い手の口座、登録、指示の貼り付け）。

Node 26（`.nvmrc`）と pnpm 10。値は `.env`（コミットしない）や Wrangler・Vercel の設定に入れ、リポジトリには書かない。

```sh
pnpm install
pnpm check   # 型の再生成で差分ゼロ → 型検査 → Biome → Knip → jscpd → Vitest → Vite ビルド → Wrangler の dry-run ×2 → Newman
```

| 使う場所 | 環境変数（名前だけ） |
|---|---|
| 買い手の MCP（`apps/buyer-mcp`、開発者の PC） | `SEPOLIA_RPC_URL`、`HEDERA_MIRROR_NODE_URL`、`API_BASE_URL`、`BUYER_ACCOUNT_ID`、`BUYER_PRIVATE_KEY`、`BUYER_SPEND_LOG`（任意） |
| 運営用のスクリプト（`scripts/`） | `OPERATOR_SEPOLIA_PRIVATE_KEY`（ENS）、`OPERATOR_HEDERA_PRIVATE_KEY`（ERC-8004・HCS）、`OPERATOR_API_TOKEN`、`HCS_TOPIC_ID`、`API_BASE_URL` |
| API（`apps/api`、Wrangler の `vars`） | `FACILITATOR_URL`、`PAYMENT_ASSET`、`PAYMENT_NETWORK`、`HEDERA_MIRROR_NODE_URL`、`HCS_TOPIC_ID`、`ALLOWED_ORIGINS`、`PRIVY_APP_ID`、`PRIVY_VERIFICATION_KEY`（公開鍵） |
| API（Wrangler の secret） | `OPERATOR_API_TOKEN` |
| 販売 MCP（`apps/seller-mcp`） | `API_BASE_URL`、`ALLOWED_ORIGINS` |
| Web（`apps/web`、Vercel、ビルド時に埋まる） | `VITE_API_BASE_URL`、`VITE_SEPOLIA_RPC_URL`、`VITE_HEDERA_MIRROR_NODE_URL`、`VITE_PRIVY_APP_ID`（[`apps/web/.env.example`](apps/web/.env.example)） |

秘密の鍵は、買い手の PC と運営の端末の `.env` だけに置く。Worker にも、PR の CI にも置かない（HCS への書き込み鍵を含む）。公開網の疎通は、手動で起動する GitHub Actions の `smoke-live`（`live-test` 環境の secret に買い手のテスト鍵。`main` でだけ動く）か、手元の `node scripts/smoke-live.ts` で行う。

ローカルで動かす：API と販売 MCP は `pnpm api dev`・`pnpm seller-mcp dev`、Web は `pnpm web dev`、記事の投入は `pnpm seed:fixture`。買い手の AI（Claude Code）への指示と `.mcp.json` の例は [`docs/demo/buyer-prompt.md`](docs/demo/buyer-prompt.md)、デモの入力は [`docs/demo/inputs/`](docs/demo/inputs/README.md)。

## なぜ Hedera の HCS に版を記録するのか

「版の記録は普通のデータベースでもよいのでは」という問いへの答え。

- **安い。** 1 メッセージあたりの費用がごく小さく、版ごとの記録に向く。
- **順番と合意の時刻がある。** 記録の順序と時刻は、ネットワークの合意で決まる（`consensus_timestamp`）。
- **誰でも読める。** Mirror Node で、誰でも本文のハッシュを照合できる。サーバーの言い分を信じる必要がない。
- **書ける鍵を絞れる。** トピックに送信鍵を設定し、書けるのを著者側の鍵だけにできる。Worker には書き込み鍵を置かない。

## まだ確かめていないこと

- **chain 296 の表し方。** ENSIP-31 の `payment-preference` と ENSIP-11 の `addr` で、Hedera Testnet を EVM チェーン 296（coinType `0x80000128`）として表した。他の ENSIP-31 対応アプリが、これを「Hedera」と読めるかは分からない。
- ENSv2 の Sepolia は、ens-contracts-v2 の main より古い版で動いている。実機の ABI に合わせて書いた（[`research.md`](specs/001-verified-line-purchase/research.md) の R-17）。
- Workers の Free プランでの CPU 時間の上限は、数値としては計測していない（超過による失敗は起きていない。R-09）。
- **画面からのウォレット購入は、1 回通しただけ。** 記事ページの「この記事を買う」から、Privy のメールログインで作った埋め込みウォレットで、口座の有効化（USDC の関連付け）、x402 での支払い、本文の表示までを、公開環境で 1 回通した（2026-12-05、`article-2-approve-beforereleasetime` 版 1。引用の照合は、HCS の記録と一致）。ウォレットは、ハッシュにだけ署名する（`secp256k1_sign`）。他の口座・別のウォレットでの確認、失敗時の挙動（残高不足、鍵が未公開の口座を有効にしない場合など）は、手元で確かめていない。
- **画面からの投稿は保存後に運営が販売開始します。** 運営CLIは `node scripts/publish-version.ts --article <記事ID> --version <版>` で対象を確認し、`--execute` でHCSに記録できます。公開網での操作は事前に確認を取ります。公開停止済みの記事の公開状態は改訂・版記録後も維持されます。

## 新規実装と再利用の境界

ハッカソンの開始後（2026-12-04）に、このリポジトリで新規に書いた（From Scratch）。コミット履歴が経過を示す。

| | 内容 |
|---|---|
| **新規に実装** | `apps/`（API・販売 MCP・買い手の MCP・Web）、`packages/shared`・`packages/openapi`、`scripts/`、`tests/`、各種の決まり（`specs/`、`.specify/`、`AGENTS.md`）、デモの入力と実行の記録 |
| **公開ライブラリの利用** | Hono、Cloudflare Agents SDK、MCP TypeScript SDK、x402（`@x402/core`・`@x402/hedera`・`@x402/fetch`）、`@hiero-ledger/sdk`、viem、Privy、Zod、React・Vite、Lism CSS、Biome・Knip・jscpd・Vitest・Newman |
| **参照のみ（コードはコピーしていない）** | 事前検証のスパイク（手順・数字・落とし穴だけを参考にした）、devcon8-workshop（参照コミット `8279b7f`。`McpAgent.serve`、Durable Object の設定、Hono の初期化、Biome の推奨設定を参考にした） |
| **事前に存在していたもの** | ERC-8004 の登録（agentId `234`、事前検証で作成）。提出用の名前と窓口に更新して使っている。デモ記事の題材は、事前検証で実際に Sepolia で再現した実験の記録（取引のハッシュは記事に載せている） |

## AI の利用

- **Claude Code（Anthropic）**：仕様駆動（Spec Kit）で、spec・plan・tasks・research・data-model・contracts（`specs/001-verified-line-purchase/`）、API・販売 MCP・買い手の MCP・Web・共有パッケージ・運営用スクリプトの実装、単体・結合・Postman のテスト、`AGENTS.md` を作成した。判断の根拠と、見つかった不備の経緯は `research.md` と `tasks.md` のメモに残している。実行中の実機の確認（公開環境の疎通）は、結果を `docs/demo/test-log.md` に記録した。
- **実行時にも Claude Code を使う**：買い手の AI は Claude Code を想定する。抜粋形式では読者の目的と公開情報を比較する。従来形式ではエラーとコードから事実を抽出し、固定の規則で条件を照合する（[`docs/demo/buyer-prompt.md`](docs/demo/buyer-prompt.md)、実演の相談の抜き出しが 5 回とも一致することは `scripts/check-extraction.ts` で確かめた）。
- **人が決めたこと**：企画と狙う賞、使う仕様と範囲、依存の追加の承認、公開環境の操作（名前の取得、鍵の保管、デプロイ、送金）、デモの入力の用意。鍵と秘密の値は AI に見せていない。
- **Codex**：概要図の HTML・アニメーション・この README の初版を作成した。概要図のコードは FetchDog 向けに作成し、既存の FetchDog ロゴとプロジェクト仕様を参照している。

抜粋形式の設計・実装・回帰テスト、実原稿を使う判定評価にはCodexを利用しました。

### 画面から著者名を発行する

投稿画面からメールでログインし、希望する `<名前>.fetchdog.eth` を入力します。希望名は署名前に30分間確保します。HBARが不足すると、署名で確認した受取ウォレットへFetchDogが初回手数料を自動送金します。著者が販売者IDの作成・登録情報の設定に署名し、その名前とウォレットの関連付けを確認します。ログインID自体はチェーンに記録しません。発行中は画面に進捗が出ます。Hedera操作の途中で閉じた場合は同じブラウザ・アカウント・名前で再開できます。APIが受け付けた後は画面を閉じてもWorkerが発行を継続します。ENSの登録後、受取口座のUSDC関連付けは著者画面で別途確認します。

**運営が初回に用意するもの**。APIのD1に `0002_author_registration.sql` を適用し、SepoliaのRPCを `SEPOLIA_RPC_URL`、テスト専用発行鍵を `REGISTRAR_SEPOLIA_KEY` としてWorkerのsecretに設定します。発行ウォレットにはSepolia ETHと、既存の `fetchdog.eth` のUserRegistryで新規名を登録する権限が必要です。親名の管理者がサブレジストリで一度だけ `grantRootRoles(1, 発行ウォレットのアドレス)` を実行します。APIは発行前に `hasRootRoles(1, address)` と残高を読みます。ビット値と引数順は[このデプロイ版の検証済みソース](https://eth-sepolia.blockscout.com/address/0x9bd8a88719068d09ecee662f36c0e3856708366a?tab=contract)で確認しました。親名の所有鍵とHCS鍵は手元で管理します。専用ウォレットはこのAPIだけで使用し、補充額で運営負担の上限を決めます。発行者は新しい名前の専用リゾルバーを用意し、記事の販売窓口・価格の更新だけを著者に委任します。WebとAPIおよび毎分のCron Triggerを反映すると有効になります。発行鍵の設定前は新規登録に503を返し、既存著者は引き続き利用できます。

運営は `0003_author_fee_grants.sql` を適用し、Hedera Testnet専用の補助ウォレットのECDSA鍵をWorkerの `HEDERA_FEE_SPONSOR_KEY` に設定して、そのウォレットにテストHBARを補充します。ログインとウォレットそれぞれで初回1回、残高5 HBARまでの不足分を補います。直近24時間の上限は全体で10件です。別途、送金1件のネットワーク手数料は最大2テストHBARです。公開環境の補充先はHedera Testnetの `0xa321d9eB80Be127731Cea4E8A4ef47eBe8adca79` です。ENS・HCS・支払い用のウォレットは別々に管理します。

端末から操作するAPIはPrivy認証付きの `GET /api/me/registration`（状態・名前の空き確認）と `POST /api/me/registration`（申請・進行）です。[初回登録仕様](specs/003-author-registration/spec.md)・[API契約](packages/openapi/backend.yaml)

著者登録のAPI・画面・模擬網テスト・構成図の更新にはCodexを使いました。
