# FetchDog 技術詳解

[English](technical-details-en.md) · **日本語**

[README](../README.ja.md) · [クイックスタート](quickstart.md)

## 普通のMarkdownを売る

著者が書くのは題名・最大5個のトピック・本文。本文から提案された1〜2行を無料で公開し、選択範囲で差し替えられます。価格の初期値は0.01テストUSDCです。既存の検証条件付き記事はそのまま使えます。改訂時には新しい版だけを抜粋形式にできます。

## 公開抜粋から購入をどう決めるか

買う前に確かめられるのは、**著者が読者と同じ作業を試した根拠があるか、そして無料部分を読んでも何が分からないか**です。たとえば「実際に決済したか」なら結果の一行で答えられます。「自分でも再現したい」なら、同じ一行が、手順を買う理由になります。

**公開する行を選ぶのは著者です。** 投稿画面はMarkdown本文のうち、見出しやコードブロックを除いた文章から、「試した」などの体験を示す表現や指定トピックを含む行を最大2行提案します。著者は候補を差し替えられます。保存時には、公開する各行が本文に実在することを確認します。[抜粋の選定と検証](../packages/shared/src/excerpt.ts)

**意味を読むのは買い手AIです。** Claude Codeは読者の相談を、題名・トピック・公開抜粋と照合します。照合結果には、読者の目的（`goal`）、必須条件を満たす根拠があるか（`fit`）、その判断に使った抜粋の原文（`evidence`）を入れます。公開情報だけで答えられるなら答え（`freeAnswer`）を、本文を必要とするなら不足している具体的な情報（`paidNeed`）を添えます。[買い手への指示](demo/buyer-prompt.md)

**購入に進める条件は買い手MCPがコードで検査します。** 目的が曖昧で確認したいことがあれば一問だけ聞き返します。それ以外は、AIが「条件に合う」と判断し、かつ根拠の引用が4文字以上で公開抜粋にそのまま含まれる場合に先へ進みます。無料の答えがあればそれを返します。購入を選べるのは、なお必要な情報が示され、価格も予算内の場合です。実際の支払いの前には、販売者・見積もり・利用可能な予算も照合します。[判定の実装](../apps/buyer-mcp/src/decision/excerpt.ts) · [公開MCPの購入処理](../apps/buyer-mcp/src/hosted/worker.ts)

購入後、手元の買い手MCPでは、選んだ一行を `cite_purchase` で購入版の本文と照合できます。[抜粋形式の仕様](../specs/002-excerpt-purchase/spec.md)

### 同じ記事、同じ2行で、相談だけを変えた例

実際の原稿から提案された公開抜粋です。[デモ原稿](demo/articles/s4-post-body.md)

> Wallet ProviderをPrivyでAgentCore paymentsの初期セットアップをしてみたよ
>
> 最終的にClaude Codeからx402決済して天気情報を呼び出してみたよ

| 読者が知りたいこと | 判定 | この2行から分かること |
| --- | --- | --- |
| Claude Codeから本当に決済を試した？ | 無料で回答 | 2行目に、決済して天気情報を呼び出したと書いてある。 |
| Privyを設定して、Claude Codeから有料APIを呼ぶ手順は？ | 購入 | 1行目と2行目が同じ作業と結果を裏付ける。抜粋には設定手順が載っていないため、本文で確かめる。 |
| Hederaで動作確認済みの手順が欲しい | 見送り | 決済に使ったネットワークが書かれておらず、読者の必須条件を裏付けられない。 |
| Privyについて知りたい | 一問確認 | 知りたいのが初期設定か、決済の呼び出し方かで必要な情報が変わる。 |

この4問は同じ原稿・同じ価格で5回試し、毎回この4通りに分かれました。ここで検証したのはこの原稿での再現性です。原文との一致は機械的に確認できますが、引用の解釈はAIに依存し、有料本文に十分な手順があるかは購入前には確定できません。[検証記録](demo/test-log.md#2026-12-05-抜粋形式のローカル検証) · [再現用スクリプト](../scripts/check-reading.ts)

## 仕組み

1. **著者が名前を持つ。** `alice.fetchdog.eth` に、販売の窓口・受け取り先・受け取る資産・エージェントの身元（ERC-8004）を ENS の記録として置く。窓口と価格の記録だけは、EAC で著者に委ねられる。
2. **記事の版を固定する。** 公開した版ごとに本文の SHA-256 を、Hedera の Consensus Service（HCS）に記録する。記録を Mirror Node で読み戻して一致するまで、その版は売れない。
3. **買い手の AI が判断する。** 公開抜粋がある記事では、AIが読者の目的、引用できる根拠、まだ必要な手順を示す。従来の検証記事では、手元で抽出した事実を記事の条件と照合する。どちらも無料で回答・一問だけ確認・購入・見送りの4通りがある。
4. **払う前に確かめる。** 名前から引いた受け取り先、登録簿の財布、402 の宛先が同じ口座か、資産とネットワークが宣言どおりか、払う側と受け取る側が USDC に関連付け済みか、予算内か。1 つでも違えば、署名せずに止まる。
5. **1 回だけ払う（x402、Hedera Testnet、0.01 テスト USDC）。** 本文を準備してハッシュを照合してから精算し、確認してから本文を返す。同じ買い手・同じ版の同時購入でも、送金は 1 回。
6. **一行を引用する。** 引用は、受け取った版の本文に実在する行で、HCS の記録とも一致するときだけ示す。
7. **払わずに読み直す。** 切断された買い手や、版が増えた後の買い手は、取引と自分の鍵の署名（一度きりの nonce つき）で、買った版を取り戻せる。

## 構成図

![システム構成。買い手の PC、ENSv2、Cloudflare Workers、Hedera、決済の関係](images/diagram/system-architecture.png)

![ENS の名前から販売者を確かめる流れ](images/diagram/ens-discovery.png)

図の元データは [`docs/images/diagram/system-architecture.drawio`](images/diagram/system-architecture.drawio) と [`docs/images/diagram/ens-discovery.drawio`](images/diagram/ens-discovery.drawio) です。英語版（審査員向けのスライドで使用）は [`docs/images/diagram/system-architecture-en.drawio`](images/diagram/system-architecture-en.drawio)・[`docs/images/diagram/ens-discovery-en.drawio`](images/diagram/ens-discovery-en.drawio) と、同名の PNG です。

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

使った ENSv2 のコントラクト（Sepolia、[公式の一覧](https://docs.ens.domains/learn/deployments/)）：ETHRegistry `0xd4ebcbbdf463c9c45784603db0ddd499bc44a8b4`、VerifiableFactory `0xda70306c98e97ece36f997a21368e53298572991`、UserRegistryImpl `0x9bd8a88719068d09ecee662f36c0e3856708366a`、PermissionedResolverImpl `0x115eb53f0c60696633855f90b138178fb40b2b2c`、UniversalResolverV2 `0x24e1d8e068620b647ca097f961a61055f4f42d72`。Sepolia の ENSv2 は ens-contracts-v2 の main より古い版で、`setText(bytes,string,string)` など実機の ABI に合わせています（[research R-17](../specs/001-verified-line-purchase/research.md)）。

### 身元（Hedera Testnet、ERC-8004）

| 項目 | 値 |
|---|---|
| Identity Registry | `0x8004A818BFB912233c491871b3d84c89A494BD9e`（chain 296） |
| agentId | `234`（所有者・agentWallet は `0x326e…5972`） |
| 登録ファイルの更新（ENS 名） | [`0x5f56…666d`](https://hashscan.io/testnet/transaction/0x5f561da836b2286ecd6a2b656b33f883f84afe010ab9750ca66e49d923f9666d) |
| 登録ファイルの更新（窓口） | [`0x2c33…a61f`](https://hashscan.io/testnet/transaction/0x2c339439341a75eb82e1cbb9d2affe35760e9c99f8bf8a643f052f9b29b2a61f) |

### 版の記録（Hedera Consensus Service）

トピック [`0.0.11737434`](https://hashscan.io/testnet/topic/0.0.11737434)（提出用に新しく作成）に、記事の版ごとの本文ハッシュを記録しています。#1 は `article-1-cancel-nopermission` の版 1、#2 は `article-2-approve-beforereleasetime` の版 1 です。

### 実際の購入（S1、2026-12-05）

実 ENS から実 402、Hedera Testnet での 0.01 テスト USDC の支払い、本文の受け取り、引用の確認までを通しました。取引は [HashScan](https://hashscan.io/testnet/transaction/0.0.7162784-1796434537-772146580) で確認できます（買い手 `0.0.10236053` から `0.0.11723619` へ 10000）。所要時間と詳細は [`docs/demo/test-log.md`](demo/test-log.md) にあります。

## ENS の記録のキー

`<著者>.<親の名前>.eth` のサブネームごとに、専用のリゾルバーへ置く（[`contracts/ens-records.md`](../specs/001-verified-line-purchase/contracts/ens-records.md)）。値は提出用の名前のものを、コードに決め打ちせず、毎回 ENS から引く。

| 記録 | キー・種類 | 誰が書けるか |
|---|---|---|
| 販売の窓口 | text `agent-endpoint[mcp]`（ENSIP-26） | 著者（EAC） |
| 価格の既定値 | text `com.fetchdog.price` | 著者（EAC） |
| 受け取り先 | `addr`、coinType `0x80000128`（ENSIP-11） | 運営のみ |
| 受け取る資産 | data `payment-preference`（ENSIP-31、ERC-7930） | 運営のみ |
| 身元の結び付け | text `agent-registration[<ERC-7930 の登録簿>][<agentId>]`（ENSIP-25） | 運営のみ |
| 身元の登録簿と agentId | text `agent-context`（ENSIP-26、JSON） | 運営のみ |

## 開発環境と設定

Node 26（`.nvmrc`）と pnpm 10。値は `.env`（コミットしない）や Wrangler・Vercel の設定に入れ、リポジトリには書かない。

```sh
pnpm install
pnpm check   # 型の再生成で差分ゼロ → 型検査 → Biome → Knip → jscpd → Vitest → Vite ビルド → Workers の dry-run → Newman
```

| 使う場所 | 環境変数（名前だけ） |
|---|---|
| 買い手の MCP（`apps/buyer-mcp`、開発者の PC） | `SEPOLIA_RPC_URL`、`HEDERA_MIRROR_NODE_URL`、`API_BASE_URL`、`BUYER_ACCOUNT_ID`、`BUYER_PRIVATE_KEY`、`BUYER_SPEND_LOG`（任意） |
| 運営用のスクリプト（`scripts/`） | `OPERATOR_SEPOLIA_PRIVATE_KEY`（ENS）、`OPERATOR_HEDERA_PRIVATE_KEY`（ERC-8004・HCS）、`OPERATOR_API_TOKEN`、`HCS_TOPIC_ID`、`API_BASE_URL` |
| API（`apps/api`、Wrangler の `vars`） | `FACILITATOR_URL`、`PAYMENT_ASSET`、`PAYMENT_NETWORK`、`HEDERA_MIRROR_NODE_URL`、`HCS_TOPIC_ID`、`ALLOWED_ORIGINS`、`PRIVY_APP_ID`、`PRIVY_VERIFICATION_KEY`（公開鍵） |
| API（Wrangler の secret） | `OPERATOR_API_TOKEN` |
| 販売 MCP（`apps/seller-mcp`） | `API_BASE_URL`、`ALLOWED_ORIGINS` |
| Web（`apps/web`、Vercel、ビルド時に埋まる） | `VITE_API_BASE_URL`、`VITE_SEPOLIA_RPC_URL`、`VITE_HEDERA_MIRROR_NODE_URL`、`VITE_PRIVY_APP_ID`（[`apps/web/.env.example`](../apps/web/.env.example)） |

ローカル版の支払鍵と運営のHCS書き込み鍵は、それぞれの端末で管理します。著者登録用のWorkerには、名前発行と初回手数料補助の専用鍵を設定します。公開網の疎通は、手動で起動する GitHub Actions の `smoke-live`（`live-test` 環境の secret に買い手のテスト鍵。`main` でだけ動く）か、手元の `node scripts/smoke-live.ts` で行う。

## なぜ Hedera の HCS に版を記録するのか

「版の記録は普通のデータベースでもよいのでは」という問いへの答え。

- **安い。** 1 メッセージあたりの費用がごく小さく、版ごとの記録に向く。
- **順番と合意の時刻がある。** 記録の順序と時刻は、ネットワークの合意で決まる（`consensus_timestamp`）。
- **誰でも読める。** Mirror Node で、誰でも本文のハッシュを照合できる。サーバーの言い分を信じる必要がない。
- **書ける鍵を絞れる。** トピックに送信鍵を設定し、書けるのを運営の版記録用の鍵だけにできる。Worker には書き込み鍵を置かない。

## まだ確かめていないこと

- **chain 296 の表し方。** ENSIP-31 の `payment-preference` と ENSIP-11 の `addr` で、Hedera Testnet を EVM チェーン 296（coinType `0x80000128`）として表した。他の ENSIP-31 対応アプリが、これを「Hedera」と読めるかは分からない。
- ENSv2 の Sepolia は、ens-contracts-v2 の main より古い版で動いている。実機の ABI に合わせて書いた（[`research.md`](../specs/001-verified-line-purchase/research.md) の R-17）。
- Workers の Free プランでの CPU 時間の上限は、数値としては計測していない（超過による失敗は起きていない。R-09）。
- **画面からのウォレット購入は、1 回通しただけ。** 記事ページの「この記事を買う」から、Privy のメールログインで作った埋め込みウォレットで、口座の有効化（USDC の関連付け）、x402 での支払い、本文の表示までを、公開環境で 1 回通した（2026-12-05、`article-2-approve-beforereleasetime` 版 1。引用の照合は、HCS の記録と一致）。ウォレットは、ハッシュにだけ署名する（`secp256k1_sign`）。他の口座・別のウォレットでの確認、失敗時の挙動（残高不足、鍵が未公開の口座を有効にしない場合など）は、手元で確かめていない。
- **画面からの投稿は、著者が自分のウォレットでHCSに記録すると販売が始まります。** 保存に成功すると、画面が著者の受取口座を支払者にして版の記録（記事ID・版・本文のSHA-256）をHCSのトピックへ送り、APIがMirror Nodeで読み戻して照合します。記録の手数料はこの口座がテストHBARで払います。トピックには送信鍵がなく誰でも書けるため、APIは「著者の口座が送った記録」だけを認めます（他人の口座の記録は `not_author` で拒否）。記録だけ失敗した版は「販売準備中」のままで、一覧の「販売を開始」でやり直せます。運営CLI（`node scripts/publish-version.ts --article <記事ID> --version <版>`、`--execute` で記録）は予備の手段として残しています。公開停止済みの記事の公開状態は改訂・版記録後も維持されます。

## 画面から著者名を発行する

投稿画面からメールでログインし、希望する `<名前>.fetchdog.eth` を入力します。希望名は署名前に30分間確保します。HBARが不足すると、署名で確認した受取ウォレットへFetchDogが初回手数料を自動送金します。著者が販売者IDの作成・登録情報の設定に署名し、その名前とウォレットの関連付けを確認します。ログインID自体はチェーンに記録しません。発行中は画面に進捗が出ます。Hedera操作の途中で閉じた場合は同じブラウザ・アカウント・名前で再開できます。APIが受け付けた後は画面を閉じてもWorkerが発行を継続します。ENSの登録後、受取口座のUSDC関連付けは著者画面で別途確認します。

**運営が初回に用意するもの**。APIのD1に `0002_author_registration.sql` を適用し、SepoliaのRPCを `SEPOLIA_RPC_URL`、テスト専用発行鍵を `REGISTRAR_SEPOLIA_KEY` としてWorkerのsecretに設定します。発行ウォレットにはSepolia ETHと、既存の `fetchdog.eth` のUserRegistryで新規名を登録する権限が必要です。親名の管理者がサブレジストリで一度だけ `grantRootRoles(1, 発行ウォレットのアドレス)` を実行します。APIは発行前に `hasRootRoles(1, address)` と残高を読みます。ビット値と引数順は[このデプロイ版の検証済みソース](https://eth-sepolia.blockscout.com/address/0x9bd8a88719068d09ecee662f36c0e3856708366a?tab=contract)で確認しました。親名の所有鍵とHCS鍵は手元で管理します。専用ウォレットはこのAPIだけで使用し、補充額で運営負担の上限を決めます。発行者は新しい名前の専用リゾルバーを用意し、記事の販売窓口・価格の更新だけを著者に委任します。WebとAPIおよび毎分のCron Triggerを反映すると有効になります。発行鍵の設定前は新規登録に503を返し、既存著者は引き続き利用できます。

運営は `0003_author_fee_grants.sql` を適用し、Hedera Testnet専用の補助ウォレットのECDSA鍵をWorkerの `HEDERA_FEE_SPONSOR_KEY` に設定して、そのウォレットにテストHBARを補充します。ログインとウォレットそれぞれで初回1回、残高5 HBARまでの不足分を補います。直近24時間の上限は全体で10件です。別途、送金1件のネットワーク手数料は最大2テストHBARです。公開環境の補充先はHedera Testnetの `0xa321d9eB80Be127731Cea4E8A4ef47eBe8adca79` です。ENS・HCS・支払い用のウォレットは別々に管理します。

端末から操作するAPIはPrivy認証付きの `GET /api/me/registration`（状態・名前の空き確認）と `POST /api/me/registration`（申請・進行）です。[初回登録仕様](../specs/003-author-registration/spec.md)・[API契約](../packages/openapi/backend.yaml)

著者登録のAPI・画面・模擬網テスト・構成図の更新にはCodexを使いました。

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
- **実行時にも Claude Code を使う**：買い手の AI は Claude Code を想定する。抜粋形式では読者の目的と公開情報を比較する。従来形式ではエラーとコードから事実を抽出し、固定の規則で条件を照合する（[`docs/demo/buyer-prompt.md`](demo/buyer-prompt.md)、実演の相談の抜き出しが 5 回とも一致することは `scripts/check-extraction.ts` で確かめた）。
- **人が決めたこと**：企画と狙う賞、使う仕様と範囲、依存の追加の承認、公開環境の操作（名前の取得、鍵の保管、デプロイ、送金）、デモの入力の用意。鍵と秘密の値は AI に見せていない。
- **Codex**：概要図の HTML・アニメーション・README の初版を作成した。概要図のコードは FetchDog 向けに作成し、既存の FetchDog ロゴとプロジェクト仕様を参照している。

抜粋形式の設計・実装・回帰テスト、実原稿を使う判定評価にはCodexを利用しました。

## Claude Code の読み手ウォレット

Claude Code は `/reader/mcp` の OAuth 認証を開始します。Worker は PKCE とローカルのコールバックを確認し、ブラウザーでは読み手が Privy にログインして予算を承認します。Worker は検証済みの利用者 ID から専用ウォレットを取得し、初回だけ作成します。署名鍵は FetchDog が管理し、署名ごとに承認期限と失効状態を確認します。購入額は D1 で予約し、USDC の関連付けは別途同意した場合に限ります。記事ページの購入権は購入時のウォレットに紐づくため、ブラウザーと MCP の購入履歴は別です。
