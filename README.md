# FetchDog

その一行を確かめた人に、AI が払う。FetchDog は、開発者の手元のエラーと、著者が記事で検証した条件を照合する技術ブログです。必要な記事の版だけを購入し、デバッグの根拠になる一行を開発者に返します。

## デモとデータの流れ

![FetchDog の購入・見送りのアニメーション。同じ 2 記事に対して、実行時エラーでは購入し、ビルドエラーでは署名も支出も 0 で終了する。](docs/demo/fetchdog-flow.gif)

アニメーションは設計上の流れを示しています。[操作できる概要図の HTML](docs/demo/fetchdog-flow.html) をブラウザで開くと、二つのケースを切り替え、一手ずつ確認できます。

- **購入**。手元のエラーが記事の検証条件に一致。著者の ENS 名から販売窓口、受取先、資産を解決し、身元と支払い要求を照合してから Hedera Testnet で x402 決済します。決済後に、本文の一行・記事の版・取引を示します。
- **見送り**。記事・版・価格・予算はそのまま、エラーだけをビルドエラーに変更。記事が扱う実行時の条件から外れるため、署名要求 0 回、支出 0 で終わります。
- **端末に残るもの**。作業中のコード、エラーの本文、署名鍵は買い手の端末に残ります。公開サービスに渡すのは検索条件、公開情報への質問、購入に必要な署名済みの支払いです。

[仕様](specs/001-verified-line-purchase/spec.md) · [デモ記事の原稿](docs/demo/articles/README.md)

## 構成図

![システム構成。買い手の PC、ENSv2、Cloudflare Workers、Hedera、決済の関係](docs/system-architecture.png)

![ENS の名前から販売者を確かめる流れ](docs/ens-discovery.png)

図の元データは [`docs/system-architecture.drawio`](docs/system-architecture.drawio) と [`docs/ens-discovery.drawio`](docs/ens-discovery.drawio) です。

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

## AI の利用

概要図の HTML・アニメーション・README の作成に Codex を使用しました。概要図のコードは FetchDog 向けに作成し、既存の FetchDog ロゴとプロジェクト仕様を参照しています。
