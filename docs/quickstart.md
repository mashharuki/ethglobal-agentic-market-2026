# FetchDog クイックスタート

[README](../README.md) · [技術詳解](technical-details.md)

## ブラウザーで試す

1. [ライブデモ](https://web-one-orpin-42.vercel.app/)で記事を開き、無料プレビューと価格を確認します。
2. メニューの「著者確認」で `alice.fetchdog.eth` を検索すると、販売窓口・受取口座・決済資産をログイン前に確認できます。
3. ブラウザーで購入する場合は、記事ページの購入ボタンからPrivyにログインします。支払いにはHedera TestnetのテストUSDCを使います。

## Claude Codeで試す

1. メニューの[「AIで接続」](https://web-one-orpin-42.vercel.app/?buyer)からPrivyにログインし、15分間の合計予算を承認します。デモ記事1件の予算は0.01テストUSDCです。
2. ブラウザーのタブを開いたまま、表示された接続コマンドをプロジェクトのターミナルで実行し、Claude Codeを開き直します。コマンドには短時間有効な認証トークンが含まれます。
3. Claudeに「FetchDogの `wallet_status` で残高を確認して」と頼みます。残高が不足していればツールが案内するテストネットのfaucetを使います。USDCの関連付けが必要な場合は、予算承認時に許可してから `associate_usdc` を使います。
4. [デモ入力](demo/inputs/README.md)の実行時エラーで記事を探し、続けてビルドエラーで試してください。同じ記事でも購入と見送りに分かれます。[購入・見送りのプロンプト](demo/buyer-prompt.md#公開買い手mcpでprivyを使う)

公開の買い手MCPでは、Claude Codeから接続・検索・販売側への質問までを確認しています。購入や引用の照合を含む検証結果は経路別に記録しています。[実行記録](demo/test-log.md)

## 著者として投稿する

メニューの「投稿」からPrivyにログインし、初回は著者名を登録して受取口座をUSDCに関連付けます。「新規投稿」で題名・トピック・本文を入力し、無料で読める抜粋を確認して保存します。運営が版のハッシュをHCSに記録し、APIが照合すると販売が始まります。

## 手元のMCPで試す（Claude Code・Codex）

1. **準備**：リポジトリを clone して `pnpm install`。Hedera Testnet の ECDSA の口座を 1 つ用意し、テスト USDC（`0.0.429274`）に関連付けて、0.02 USDC 以上を入れる（`node scripts/associate-token.ts --key-env <鍵の変数名> --execute`、USDC は Circle の蛇口）。使うのはテスト専用の鍵だけ。
2. **環境変数**：`SEPOLIA_RPC_URL`、`HEDERA_MIRROR_NODE_URL`、`API_BASE_URL`（公開 API の URL）、`BUYER_ACCOUNT_ID`、`BUYER_PRIVATE_KEY` を、シェルに設定する（値はリポジトリに書かない）。
3. **登録**：Claude Code は `.mcp.json`、Codex は `~/.codex/config.toml` の `[mcp_servers.fetchdog-buyer]`。そのまま貼れる例は [`docs/demo/buyer-prompt.md`](demo/buyer-prompt.md)。
4. **指示**：同じファイルの「指示（そのまま貼る）」を貼り、相談（エラー、関連コード、予算 0.01 テスト USDC）を渡す。AI が事実を抜き出し、`assess_article` が `buy`・`skip`・`ask_one`・`answer_free` のどれかを返す。買うのは `buy` のときだけ。
5. **試せる入力**：[`docs/demo/inputs/`](demo/inputs/README.md)（実行時エラーで買う、ビルドエラーで見送る、権限の一覧の有無で聞き返す・無料で答える）。

## 開発用セットアップ

リポジトリのルートで、Node（`.nvmrc`）とpnpm 10を使います。

```sh
pnpm install
pnpm check
```

API・販売MCP・Webは、それぞれ別のターミナルで `pnpm api dev`、`pnpm seller-mcp dev`、`pnpm web dev` を実行します。ローカルの記事は `pnpm seed:fixture` で投入できます。[環境変数と運営設定](technical-details.md#開発環境と設定)
