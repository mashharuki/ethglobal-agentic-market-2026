# FetchDog

[English](README.md) · **日本語**

**アウトプットの安売りはもうやめよう。**

![FetchDog](docs/branding/icon-wide.png)

## 概要

FetchDogは、読者のAIが技術記事を試し読みし必要な記事だけ判断して購入できるプロダクトです。著者はMarkdownで記事を書き、無料で読める1〜2行を選びます。AIは抜粋のどの言葉が相談に合うかを示します。そこに答えがあれば無料で回答し、再現手順などがまだ必要なら予算と著者のENS名を確かめてx402で支払います。読者に返すのは、回答とその根拠になった情報です。

[ライブデモ](https://web-one-orpin-42.vercel.app/?lang=ja) · [クイックスタート](docs/quickstart.md) · [技術詳解：無料の1〜2行でどう購入を決めるか](docs/technical-details.md#公開抜粋から購入をどう決めるか)

## このプロダクトを作りたいと思ったきっかけ

技術者のアウトプットに真なる付加価値を付与し、かつての技術のアウトプットの楽しさ・価値を取り戻したいと思ったことがきっかけです。

生成AIによってQiitaやDev.toなど大量の技術ブログが増えた(その数が増えること自体は悪いことではない)。しかし同じような内容・クオリティの記事が量産されてしまっておりうんざりしている人もたくさんいる。この影響は技術ブログのみならず技術カンファレンスや技術者コミュニティのあり方を問う事態にまで発展している(もうAIが全部やってくれるからカンファレンスとか技術ブログをやっても意味がないのでは？？ ということです)

技術ブログについても手書きしたときはわざわざ手書きを公言する人も出てきている。

これらの問題の根本的な課題はアウトプットのハードルが劇的に下がってしまったことにあると考えている。しかもブログに公開したらその内容はAI Agentによって無料で大量に検索・インプットされそれがさらに他の人のアウトプットに使われる。。。

まさに技術や知識の”安売り”状態となっている… これが皆がうんざりしている理由。

その解決のためのプロダクトを作りたいと考えて FetchDogを作りました。

## デモとデータの流れ

同じ2記事を、違うエラーで試します。実行時エラーの相談では、再現手順が載った記事を0.01テストUSDCで購入。ビルドエラーの相談では、どちらの記事も対象外なので支出はゼロです。

![記事の投稿から、AIが購入または見送りを決めるまで](docs/images/flow/fetchdog-flow.gif)

[操作できるフロー図](docs/images/flow/fetchdog-flow.html) · [実際の購入取引](https://hashscan.io/testnet/transaction/0.0.7162784-1796434537-772146580)

## 構成図

![販売MCPの見積もりからPrivyでの署名、著者へのx402決済まで](docs/images/diagram/system-architecture.png)

[ENSの名前解決図](docs/images/diagram/ens-discovery.png)

**署名の信頼前提**　旧委任方式では、予算承認から15分間、FetchDogのサーバー鍵で利用者のウォレットの任意のハッシュに署名でき、予算・宛先・価格を検査するのはFetchDogのサーバーコードだけです。公開版の読み手専用ウォレットでは期限後もサーバー鍵に所有者権限が残るため、15分の期限もサーバーが守りますが、手元の鍵で署名するstdio版ではこの信頼は不要です。

Claude CodeとCodexを実装・テスト・図の作成に使用しました。[新規実装・再利用・AI利用の内訳](docs/technical-details.md#新規実装と再利用の境界)

## 提出用の名前・コントラクト・取引（すべてテストネット）

### ENS（Ethereum Sepolia、ENSv2）

| 項目 | 値 |
| :--- | :--- |
| 親の名前 | [fetchdog.eth](https://sepolia.explorer.ens.domains/fetchdog.eth) |
| デモ著者の名前 | `alice.fetchdog.eth` |
| 著者名の登録取引 | [Sepolia Etherscan](https://sepolia.etherscan.io/tx/0x828b3a4dfa1ce2ccb5d3c2dc8c90e5c0af944439df02b399f8c71bdfe80c23e8) |

[ENSレコード・コントラクト・取引一覧](docs/technical-details.md#提出用の名前コントラクト取引すべてテストネット)

### 公開環境

| 項目 | URL |
| :--- | :--- |
| API（x402 リソースサーバー） | `https://fetchdog-api.avp-104-106-107-a78.workers.dev` |
| 販売 MCP | `https://fetchdog-seller-mcp.avp-104-106-107-a78.workers.dev/mcp` |
