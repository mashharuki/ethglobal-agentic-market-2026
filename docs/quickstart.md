# FetchDog クイックスタート

[English](quickstart-en.md) · **日本語**

[README](../README.ja.md) · [技術詳解](technical-details.md)

## ブラウザーで試す

1. [ライブデモ](https://web-one-orpin-42.vercel.app/?lang=ja)で記事を開き、無料プレビューと価格を確認します。
2. メニューの「著者確認」で `alice.fetchdog.eth` を検索すると、販売窓口・受取口座・決済資産をログイン前に確認できます。
3. ブラウザーで購入する場合は、記事ページの購入ボタンからPrivyにログインします。支払いにはHedera TestnetのテストUSDCを使います。

## Claude Codeで買い手として試す

Claude Codeから公開の買い手MCP（`fetchdog-cloud`）を使います。**ブラウザー**でウォレットと予算を設定し、**ターミナル**で一度接続します。そのあとは **Claude Codeの会話欄**に日本語で依頼できます。リポジトリのcloneやローカルサーバーの起動は不要です。

**準備**　Claude Codeを使いたいフォルダでターミナルを開き、次のコマンドでバージョンを確認します。未導入なら、先にインストールと初回ログインを済ませてください。[Claude Code公式クイックスタート](https://code.claude.com/docs/en/quickstart)

```sh
claude --version
```

### 1. ブラウザーで予算を決める

1. FetchDogのメニューから[「AIで接続」](https://web-one-orpin-42.vercel.app/?buyer&lang=ja)を開き、Privyでログインします。初回はウォレットが作られ、画面に自分のアドレスが出ます。
2. デモ記事を1件試すなら、15分間の合計予算に **0.01** と入力します。初めてこのウォレットでテストUSDCを使う場合は「USDCの関連付け」を許可します。関連付けには自分のテストHBARを使います。
3. 「予算を承認」を押して署名し、**「接続コマンドをコピー」** を押します。承認時点の記事代はゼロです。「タブを閉じても購入を許可」が表示されている場合は、承認前に選ぶと、コマンドをコピーした後にタブを閉じられます。通常モードでは購入が終わるまでタブを開いておきます。Claude の `stop_session` で途中停止できます。

### 2. ターミナルでClaude Codeに接続する

準備で開いたターミナルに、**画面からコピーした接続コマンドをそのまま貼り付けて実行**します。このコマンドには自分の予算を使える短時間のトークンが含まれるため、貼り付け先はシェルです。

続いて同じフォルダからClaude Codeを起動します。すでに開いていた場合は開き直してください。

```sh
claude
```

ここから入力先は **Claude Codeの会話欄** です。まず次を入力し、MCP一覧で `fetchdog-cloud` の接続状態を確認します。

```text
/mcp
```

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

関連付け後、テストUSDC残高が0.01未満なら、案内されたUSDCのfaucetでHedera Testnetを選び、自分の入金先に補充します。反映は同じ残高確認プロンプトで確かめられます。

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

**終了・再接続**　使い終わったらブラウザーで「停止」を押します。15分を過ぎた場合や予算を変更する場合は、同じプロジェクトのターミナルで以前の登録を外し、手順1で承認し直して新しい接続コマンドを実行します。

```sh
claude mcp remove --scope local fetchdog-cloud
```

購入途中で接続が切れた場合は、再購入の前にFetchDogの取引一覧を確認してください。[デモ入力](demo/inputs/README.md) · [経路別の実行記録](demo/test-log.md)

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
