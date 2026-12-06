# FetchDog クイックスタート

[English](quickstart-en.md) · **日本語**

[README](../README.ja.md) · [技術詳解](technical-details.md)

## ブラウザーで試す

1. [ライブデモ](https://web-one-orpin-42.vercel.app/?lang=ja)で記事を開き、無料プレビューと価格を確認します。
2. メニューの「著者確認」で `alice.fetchdog.eth` を検索すると、販売窓口・受取口座・決済資産をログイン前に確認できます。
3. ブラウザーで購入する場合は、記事ページの購入ボタンからPrivyにログインします。支払いにはHedera TestnetのテストUSDCを使います。

## Claude Codeで買い手として試す

### 1. ターミナルで接続先を追加

Claude Codeを使うフォルダで実行します。

```sh
claude mcp add --scope local --transport http fetchdog-reader https://fetchdog-buyer-mcp.avp-104-106-107-a78.workers.dev/reader/mcp
claude
```

### 2. Claude Codeからログイン

会話欄に入力します。

```text
/mcp
```

**fetchdog-reader → Authenticate** を選び、開いたブラウザーで読み手としてPrivyにログインします。記事1件なら15分間の予算は **0.01テストUSDC**。初回は必要に応じてUSDC関連付けも許可し、「予算を承認してClaudeに戻る」を押します。承認後はタブを閉じられます。

入金先は次の手順で確認できます。FetchDogが管理するMCP専用のテストウォレットです。同じログインで再接続すると残高を引き継ぎます。Webでの記事購入には従来のウォレットを使います。

**署名の信頼前提**　旧委任方式では、予算承認から15分間、FetchDogのサーバー鍵で利用者のウォレットの任意のハッシュに署名でき、予算・宛先・価格を検査するのはFetchDogのサーバーコードだけです。公開版の読み手専用ウォレットでは期限後もサーバー鍵に所有者権限が残るため、15分の期限もサーバーが守りますが、手元の鍵で署名するstdio版ではこの信頼は不要です。

### 3. Claudeに残高を聞く

次の文を会話欄に貼り付けます。ウォレットアドレス、残高、残り予算が返れば、自分のウォレットを呼び出せています。

```text
FetchDogの wallet_status を呼んで、私のHedera Testnetの入金先、HBARとテストUSDCの残高、
USDCの関連付け状態、残り予算を表示して。残高が足りなければfaucetのリンクも教えて。
```

購入にはウォレットのテストUSDC残高と承認済み予算の両方が必要です。初回は、案内されたfaucetでテストHBARを用意し、未関連付けなら次の文を送ります。関連付け済みならこの操作は省けます。

```text
FetchDogの associate_usdc で、このウォレットをテストUSDCに関連付けて。
ジョブIDが返ったら job_status で完了を確認し、wallet_status で結果を見せて。
```

関連付け後、テストUSDC残高が0.01未満なら、案内されたUSDCのfaucetでHedera Testnetを選び、自分の入金先に補充します。初回の入金後は「wallet_status を waitForFirstUsdc=true で呼んで」と頼むと、残高がゼロの間は4秒間隔で最大2回読み直します。

### 4. 無料で記事を探す

まずは購入せずに、販売MCPから回答を受け取るところまで試せます。次の例の型エラーは記事の対象外なので、期待する結果は**支出ゼロ**です。

```text
FetchDogの search_articles で「NoPermission」を検索して。
cancelTimeLockExecution の記事について、ask_scope で販売MCPに
「ビルド時の型エラー TS2345 も対象ですか？」と聞いて。
いまは購入せず、記事名と販売側の回答だけ教えて。
```

### 5. 相談に合う記事を1件だけ買う

購入も試す場合は、次の文を送ります。今回は実行時エラーを相談します。買い手MCPの `assess_and_buy` は、条件が合えば購入を開始します。

```text
@bloxchain/sdk 2.0.2 を使っています。所有者のウォレットで
cancelTimeLockExecution(13n) を呼ぶと、実行時の試算で NoPermission が返りました。
権限の一覧は手元にありません。次に何を確認すべきですか？

FetchDogで候補を検索し、無料プレビューで答えられればそのまま教えて。
本文が必要なら assess_and_buy で条件を照合し、一致する記事を最大1件、
0.01テストUSDCまでで購入して。ジョブIDが返ったら job_status で結果を確認して。
購入できたら、回答の根拠になった本文の一行、記事の版、取引IDを示して。
```

使い終わったら Claude で `stop_session` を呼びます。期限切れや予算変更時は `/mcp` から再認証してください。

購入途中で接続が切れた場合は、再購入の前にFetchDogの取引一覧を確認してください。[デモ入力](demo/inputs/README.md) · [経路別の実行記録](demo/test-log.md)

## 著者として投稿する

メニューの「投稿」からPrivyにログインし、初回は著者名を登録して受取口座をUSDCに関連付けます。「新規投稿」で題名・トピック・本文を入力し、無料で読める抜粋を確認して保存します。保存すると、あなたのウォレットが版のハッシュをHCSに記録し（手数料は受取口座がテストHBARで払います）、APIが照合すると販売が始まります。記録に失敗したときは、一覧の「販売を開始」を押してください。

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
