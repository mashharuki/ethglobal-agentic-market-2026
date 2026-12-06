# FetchDog デモ収録台本

| 練習する動画 | 日本語 | English | 編集後の尺 |
| --- | --- | --- | --- |
| Finalist（D1） | [読み上げ台本](finalist-script-ja.md) | [Spoken script](finalist-script-en.md) | 3:50 |
| ENS（D2） | [読み上げ台本](ens-script-ja.md) | [Spoken script](ens-script-en.md) | 3:30 |

## 収録キューと貼り付け用プロンプト

**Finalistは一人の著者・一つの記事・二つの質問で通す。** 前半で著者のENS名と受取口座を映し、後半で同じ口座に届いた金額を映す。無料の場面は全体図に戻る前に置く。購入では「どう直した？」、無料では「所有者でも起きた？」と聞く。無料画面で引用を読めるよう、2秒ほどカーソルを止める。

### 原稿と収録の準備

- [実験の原稿](articles/article-1-cancel-nopermission.md)を根拠に、英語版は題名を **Why my cancel call failed** として準備する。本文には、所有者が遭遇した症状、対象の関数に必要だった権限、読み戻して確認した内容を残す。下記の短い原稿を本文欄に貼り、先頭の2行を無料抜粋に選ぶ。直し方を本文に残すと、質問による判断の違いを映しやすい。
- 著者と読者は別のブラウザープロフィールにする。著者は新しいサブネームを発行できるログイン、読者は今回の版をまだ買っていないウォレットを使う。著者と読者のUSDC関連付け、読者のテストUSDC・HBARを準備。買い手の予算は収録直前に0.01テストUSDCで承認し、Privyの署名タブを開いておく。[接続手順](../quickstart.md)
- 公開の順番は「保存 → 運営が該当版のハッシュをHCSに記録 → アプリで販売中を確認」。保存直後と販売開始後をつなぐなら「版の記録後」と短く字幕を入れる。ENS Explorerでは新しい**著者名**を開き、カスタムレコードの読みにくい項目はアプリの「著者確認」で見せる。
- 編集で省くのはログインコードの入力、faucet入金、ネットワークの待ち時間。署名や購入を装う別取引は使わず、実際の取引IDからHashScanを開き、**トークン移動の受取口座と正の金額**を映す。口座番号やハッシュは読まない。接続コマンドのトークンを画面に出さない。
- リハーサルで有料版を買ったら、その取引の映像を使うか、本番では未購入の別の買い手を使う。払い直しを指示する前に取引履歴を確認する。無料の場面は、購入済み本文が会話に残っていない**新しいチャット**で、公開抜粋だけを根拠に撮る。

```text
I tried to cancel a pending request as the owner on Sepolia.
The call failed with NoPermission during simulation.

The request was a call to setText. My wallet already had permission to call
the cancel method. What I missed was that the target function, setText,
also needed TD_CANCEL.

Adding setText a second time left its old permissions in place. In one role
update, I removed the old entry and added it back with the original action
plus TD_APPROVE and TD_CANCEL. I then read the permissions back with
getActiveRolePermissions. This time the owner could cancel request 13.

Successful cancel on Sepolia:
https://sepolia.etherscan.io/tx/0xcb32adc4a96775cf22a8487e4d8ed368382749748dc83495dd50823ce1bafba6
```

### Claude Codeに貼る文（読み上げ不要）

購入時は検索で同名の過去記事を選ばないよう、以下の <AUTHOR> を撮影で発行したENS名に置き換える。日本語で練習する場合も同じ記事・同じ版を使う。

**残高 / Wallet**

```text
Use FetchDog wallet_status. Show my Hedera Testnet account, USDC balance,
USDC association, and remaining budget. Show USDC in decimal units.
```

**購入 / Paid**

```text
On Sepolia I called cancelTimeLockExecution as the owner. Simulation failed
with NoPermission. What did the author change, and how did they check it?
Find “Why my cancel call failed” by <AUTHOR> with search_articles.
Show what matches in its free excerpt and what information is still missing.
If the post fits, use assess_and_buy for this version only, up to 0.01 test USDC.
If queued, poll job_status. Show the answer with a line from the purchased text,
the article version, and the payment transaction ID.
```

**無料 / Free**（新しい会話）

```text
Find “Why my cancel call failed” by <AUTHOR> on FetchDog. Did the owner
actually see NoPermission in simulation? Use only its public preview.
Quote the words that answer my question. Do not buy or retrieve paid text.
```

3つ目は「この記事は対象外か」ではなく「無料の2行だけで答えが出るか」の実演。別のエラーが記事の対象外である場合は見送り（skip）。2つは区別して話す。

### ENS版を撮るとき

[ENS中心の図](../images/diagram/ens-discovery-en.png)と[実機検証ログ](test-log.md)の「S7 live: stale payee」を先に開く。この記録は `alice.fetchdog.eth` で取得した実際の402を使い、照合用のENS受取先をテストで差し替えた結果。画面には「記録済みテスト / Recorded test · alice.fetchdog.eth」と出す。今回発行したサブネームのオンチェーン記録を変更した場面と混同しない。実際の購入・着金のカットはFinalist版から再使用できる。

### 英語で練習する目安

金額は **one cent in test U-S-D-C**、ENSは **E-N-S**、x402は **X four oh two**。長い関数名は画面で指し、口では **cancel this request** と言う。Finalist版は **0:30で著者画面、1:35で読者、2:58で無料の質問、3:23で構成図** が目印。遅れたら説明を足さず、数字と著者の口座を指して次へ進む。

| 元の案から短くした箇所 | 画面に残すもの |
| --- | --- |
| 入金とチェーン確定の待ち時間 | 入金後の残高、発行された名前、販売中の版 |
| 投稿後にもう一度ENSのサイトへ移る操作 | 新しい名前は発行直後にExplorerで提示。投稿後は記事の版と著者確認カードに集中 |
| 全機能・規格名の読み上げ | Finalistは支払いまでの矢印、ENS版は名前・販売窓口・受取先を指す |

---

## 参考：従来の構造化記事とローカルMCPを使う収録メモ

以下は初期の構成案と当時の確認状況。今回の本番と練習には上の4本の台本を使う。


本人が話す（大会ルール：AI の読み上げ・TTS は不可）。**台詞は、そのまま読まず、自分の言葉に直して話す。** 数字と固有名詞だけは、画面と合わせる。

正本：66 の 5 章（デモの流れ）、D1・D2 の「できた」の定義。実機の結果は `test-log.md`。

## 抜粋形式を使う場合の冒頭（D1）

1. AgentCore／Privyの原稿を投稿画面に貼り、題名・トピック・本文と、提案された無料の2行を映す。購入前の読者とAIにも同じ2行が見える。
2. 同じ版に「Claude Codeから決済まで試した？」と聞く。無料の2行目を示して終了。次に「Privyでその設定を再現する手順を知りたい」と聞く。AIが公開情報で分かったこと、足りない手順、価格を示す。
3. 買う場面では、ENSから解決した著者、実際の送金、購入後の設定手順の原文を映す。比較として「Hederaで実証した例が必要」に切り替え、公開抜粋にチェーンの根拠がなく支出ゼロになるところを見せる。

この構成で公開環境を収録する前に、新形式の記事を運営CLIでHCSに記録し、この版の実決済と引用をリハーサルする。現時点の検証範囲は [検証ログ](test-log.md) を参照。

## 0. 守ること（大会ルール）

- 2〜4 分、720p 以上、**早送りなし**、スマホ撮影なし、説明文だけの画面に音楽を流さない
- 待ち時間は、**カット編集**ならよい（早送りは不可）。購入は 7 秒前後なので、カットは要らないはず
- 自己紹介は 20 秒以内、スライドは 1 枚あたり箇条書き 4 点まで
- **ライブデモのリンク（Vercel）は、動画とは別に、提出フォームに必ず付ける**（ENS の必須条件）

## 1. 撮る前に決めること（先に読む）

| 論点 | 状況 | 提案 |
|---|---|---|
| **買う回数** | 購入は 1 テイクにつき 1 回（0.01 USDC）。同じ買い手は、同じ記事を 2 回買えない | 収録用の買い手を、テイクの数だけ用意する。または練習を「署名の直前まで」（`smoke-live.ts` の計画のみ、支出 0）で行い、本番の 1 回だけ払う |
| **収録用の買い手** | `0.0.11740848` は `article-1` を購入済み。S1 の入力（`docs/demo/inputs/`）は `article-1` 用 | **本番用に、まだ何も買っていない買い手をもう 1 つ**用意する（USDC の関連付けと 0.02 USDC 以上）。手順は、これまでと同じ |
| **外部の初見質問**（66 の台本 4） | 結果は未取得 | 実数が無ければ、画面に「デモ用の例」と出す。取れていれば、実数を出す |
| **EAC で著者が自分の記録を直す** | 付与と `--check`（許可・拒否の 6 項目）は実機で確認済み。**著者の鍵で実際に書き換える操作は未実施** | 実際に書き換えて見せるなら、事前に 1 回、通しておく（手順は `AGENTS.md` と前回の `cast send`）。通していなければ、`--check` の表を見せる（これは本物の結果） |
| **公開画面からの著者の投稿**（S4） | 未実施 | 動画に入れないなら、触れない |

## 2. D1：Finalist 動画（目標 3 分 30 秒）

審査の 5 基準（Technicality・Originality・Practicality・Usability・WOW）を 1 本で見せる。**WOW は 2 番目の場面（同じ記事で、エラーだけ変えると見送る）。**

| # | 時間 | 画面 | 話す内容（要点） |
|---|---|---|---|
| 1 | 0:00〜0:20 | 表紙 → Problem（発表スライド2枚目） | 「AIで記事は書きやすくなった。でも、同じ例を同じ書き方で何度も読む。勉強会でも同じ話なら、何のために集まるんだろう。私が聞きたいのは、その人が試して分かったことです」 |
| 2 | 0:20〜0:50 | 開発者の端末：エラー（`runtime-error.txt`）と `call.ts` | 「その知見が役に立ったら、書いた人に払いたい。FetchDogではAIがENSで著者の受取先を確かめ、x402で記事を買います。たとえば、`cancelTimeLockExecution` を呼ぶと `NoPermission`。Claude Code に、予算 0.01 テスト USDC を渡して、調べさせます」 |
| 3 | 0:50〜1:30 | Claude Code が事実を抜き出し、`assess_article` の結果（`buy`、購入理由、未確認事項、価格） | 「AI は、まず自分のコードから事実だけを抜き出します。判断は、固定の規則です。同じ入力なら、いつも同じ判断になります。買う理由と、**まだ分からないこと**を、買う前に出します」 |
| 4 | 1:30〜2:10 | ENS の解決（名前 → 窓口・受け取り先・資産・身元）→ 署名の前の 3 項目の確認 → 支払い | 「相手は、`alice.fetchdog.eth` という名前だけで見つかります。窓口、受け取り口座、受け取りたい資産を、ENS から引きます。さらに、ERC-8004 の身元が、両方向でこの名前と結び付いていて、財布が一致することを確かめてから、署名します」 |
| 5 | 2:10〜2:35 | 結果の一画面：引用した一行、記事の版、HCS の版ハッシュ、HashScan の取引 | 「引用した一行は、有料の本文の、この版のものです。版のハッシュは、Hedera の HCS の記録と一致しています。代金 0.01 USDC は、著者の口座に、直接届きました」（HashScan を開く） |
| 6 | 2:35〜3:15 | **同じ記事・同じ版・同じ価格で、エラーだけビルドエラーに変える**（`build-error/`） | 「同じ SDK、同じ記事、同じ価格です。変えたのは、エラーだけ。今度は、ビルドエラーです。この記事は、実行時の失敗だけを確かめています。だから AI は、**買わずに**見送ります。理由を出して、署名 0 回、支出ゼロです」 |
| 7 | 3:15〜3:30 | 一枚図に戻る、ライブデモの URL | 「買うか見送るかを、記事の著者が書いた検証条件と、手元のコードの照合で決める。払う先は、実験をした人です。ライブデモは、ここです」 |

**4 つの結果への言及（T077）：** 場面 6 の終わりに、一言で触れる。「AI の判断は 4 つあります。買う、見送る、権限の一覧が添付されていれば無料で答える、足りない情報を 1 つだけ聞き返す。入力 A と B で、この 2 つも実機で確かめています」（画面は出さず、話すだけで 5 秒。長くなる場合は省く）。

**注意：** 見送りの場面（6）は、**収録中の本番の買い手でも署名 0・支出ゼロ**のはずです（`live-scenarios consult "build error"` で、事前に確認できる）。

## 3. D2：ENS の動画（目標 3 分）

ENS の審査員向け。**ENS が飾りではないこと**を見せる。D1 の場面 4 を、詳しく伸ばした形。

| # | 時間 | 画面 | 話す内容（要点） |
|---|---|---|---|
| 1 | 0:00〜0:15 | ライブデモの URL を、クリーンなブラウザで開く（ログインなし） | 「これは、動くライブデモです。ログインは要りません」 |
| 2 | 0:15〜1:00 | ライブデモの名前の解決（`alice.fetchdog.eth`）：窓口・受け取り先・資産・身元 | 「Sepolia の ENSv2 で、名前を、**その場で**引きます。決め打ちはありません。窓口は `agent-endpoint[mcp]`、受け取り先は Hedera の口座（`addr`、coinType `0x80000128`）、受け取りたい資産は `payment-preference`（ENSIP-31）です」 |
| 3 | 1:00〜1:40 | 身元の 3 項目：ENS → ERC-8004、ERC-8004 → ENS、財布 = 受け取り先 | 「`agent-registration`（ENSIP-25）で、この名前と、Hedera 上の ERC-8004 の身元 #234 が、**両方向**で結び付いています。身元の財布と、受け取り先が同じ口座であることも確認します。食い違えば、署名の前に止まります」（旧い受け取り先で止まる実機の結果を見せてもよい：`live-scenarios stale-payee`） |
| 4 | 1:40〜2:30 | EAC：著者が、自分の窓口と価格の記録だけ、直せる | 「親の名前の下に、著者ごとのサブネームがあります。EAC で、著者には、**窓口と価格の記録だけ**の編集権を渡しました。受け取り先と身元は、渡していません。だから著者は、支払い先を書き換えられません」（`grant-eac.ts --check` の表：許可 2、拒否 4。実際の書き換えを撮れていれば、それも） |
| 5 | 2:30〜3:00 | 購入の通し（D1 の場面 4〜5 を短く）→ HashScan | 「名前から、窓口を見つけ、身元を確かめ、払い、本文を受け取る。ENS が、見つけて、確かめて、払うための名前になっています」 |

## 4. 実行するコマンド（場面ごと）

すべて、リポジトリのルート（`ethglobal-agentic-market-2026`）で実行する。**鍵・RPC のキーは `.env` から読み込み、画面に出さない**（`echo` もしない）。

### 4-0. 撮影の前日（準備と確認）

```bash
# 1. 全ゲート（9 項目）。落ちたら撮らない
pnpm install --frozen-lockfile
pnpm check

# 2. 収録用の買い手に切り替えた新しいシェルで、ID だけ確認（鍵は出さない）
echo "$BUYER_ACCOUNT_ID"          # 本番用の買い手の ID（まだ何も買っていないもの）であること

# 3. 買い手の準備：USDC の関連付け（最初の署名で鍵が公開される）と残高
node scripts/associate-token.ts --key-env NEW_BUYER_PRIVATE_KEY             # 確認のみ
node scripts/associate-token.ts --key-env NEW_BUYER_PRIVATE_KEY --execute   # 送る
curl -s "https://testnet.mirrornode.hedera.com/api/v1/accounts/$BUYER_ACCOUNT_ID/tokens?token.id=0.0.429274"   # balance が 10000 以上

# 4. 公開網の疎通（署名の直前まで。支出 0）。ENS・身元・販売 MCP・判断・402 の確認
node scripts/smoke-live.ts

# 5. S2・S3 の予行（Claude Code で事実を抜き出す。署名 0・支出 0）
node scripts/live-scenarios.ts consult all
node scripts/live-scenarios.ts consult "build error"     # 見送りの場面だけ

# 6. 名前の解決（読み取りのみ）
node scripts/register-seller.ts --name alice.fetchdog.eth --verify --rpc "$SEPOLIA_RPC_URL"
```

### 4-1. 収録用の作業フォルダと Claude Code の設定（場面 2〜3、6）

Claude Code は、**リポジトリの外の、空のフォルダ**で起動する（リポジトリの中身や `.env` が見えないように）。添付の素材は、そこへコピーする。

```bash
mkdir -p ~/fetchdog-demo && cd ~/fetchdog-demo
REPO=~/git/ethglobal-agentic-market-2026

# 場面 2〜3（買う）の素材：package.json、call.ts、runtime-error.txt
mkdir -p buy && cp $REPO/docs/demo/inputs/package.json $REPO/docs/demo/inputs/runtime/{call.ts,runtime-error.txt} buy/

# 場面 6（見送る）の素材：package.json、call.ts（ビルドエラー版）、compiler-output.txt
mkdir -p skip && cp $REPO/docs/demo/inputs/package.json $REPO/docs/demo/inputs/build-error/{call.ts,compiler-output.txt} skip/
```

買い手の MCP は、`.mcp.json` に書く（`docs/demo/buyer-prompt.md` の例。**値は書かず、名前だけ**。`args` は、リポジトリの絶対パスにする）。

```bash
cat > ~/fetchdog-demo/.mcp.json <<'EOF2'
{
  "mcpServers": {
    "fetchdog-buyer": {
      "command": "node",
      "args": ["/Users/harukikondo/git/ethglobal-agentic-market-2026/apps/buyer-mcp/src/stdio.ts"],
      "env": {
        "SEPOLIA_RPC_URL": "${SEPOLIA_RPC_URL}",
        "HEDERA_MIRROR_NODE_URL": "${HEDERA_MIRROR_NODE_URL}",
        "API_BASE_URL": "${API_BASE_URL}",
        "BUYER_ACCOUNT_ID": "${BUYER_ACCOUNT_ID}",
        "BUYER_PRIVATE_KEY": "${BUYER_PRIVATE_KEY}"
      }
    }
  }
}
EOF2

# 収録用の値は、買い手に必要な 5 つだけを書いた別ファイル（~/fetchdog-demo/.env.recording、コミットしない・画面に出さない）から読み込む。
# リポジトリの .env は読み込まない（運営の鍵が、Claude Code のシェルに入ってしまうため）。
#   SEPOLIA_RPC_URL / HEDERA_MIRROR_NODE_URL / API_BASE_URL / BUYER_ACCOUNT_ID / BUYER_PRIVATE_KEY
set -a; source ~/fetchdog-demo/.env.recording; set +a
# 本番用の買い手に切り替わっていることを、ID だけで確認
echo "$BUYER_ACCOUNT_ID"

cd ~/fetchdog-demo && claude
```

Claude Code の中で、最初に `docs/demo/buyer-prompt.md` の「指示（そのまま貼る）」を貼る。

**場面 2〜3（買う）で入力する相談（そのまま）：**

```text
所有者で `cancelTimeLockExecution(txId)` を呼ぶと `NoPermission` になります。buy/ の添付のコードと実行結果から、次に何を確認すればよいですか？　調査予算は0.01テストUSDCです
```

**場面 6（見送る）で入力する相談（そのまま）：**

```text
`cancelTimeLockExecution(txId)` を呼ぶコードでエラーが出ています。skip/ の添付のコードと出力から、次に何を確認すればよいですか？　調査予算は0.01テストUSDCです
```

> **Codex でも撮る場合：** 登録の書式は `docs/demo/buyer-prompt.md` の「Codex の場合」。指示は同じ文を貼る。収録は Claude Code で撮る前提（Codex は未検証）。

> **未確認：** 対話の Claude Code から買い手の MCP を呼ぶ通しは、収録の形ではまだ実行していない（同じ処理は、`smoke-live.ts` と `live-scenarios.ts` で実機確認済み）。**必ず、見送りの場面で予行**（支出 0）をしてから、購入を撮る。`claude` の起動で `fetchdog-buyer` が接続されていること（`/mcp`）も、予行で確認する。

### 4-2. 場面 4〜5：ENS の解決と購入、結果の画面

購入そのものは、上の対話（場面 2〜3）の中で、AI が `resolve_seller` → `buy_article` を呼んで行う。**画面に出すもの：**

| 見せるもの | どこで |
|---|---|
| ENS の解決（名前 → 窓口・受け取り先・資産・身元）、署名前の 3 項目 | 対話の中の `resolve_seller` の結果。または、ライブデモ https://web-one-orpin-42.vercel.app/ の名前の解決 |
| 取引（HashScan） | `https://hashscan.io/testnet/transaction/<取引 ID>`（購入の結果の `transactionId`。`-` の形をそのまま） |
| 版・HCS の記録・取引が一画面の受領画面 | `https://web-one-orpin-42.vercel.app/?tx=<取引 ID>` |
| ENS の記録そのもの | https://sepolia.app.ens.domains/alice.fetchdog.eth |

**対話が途中で止まったとき（二重に払わない）：**

```bash
# 取引 ID が分かっているなら、払わずに読み直せる
node scripts/smoke-live.ts --redeem <取引 ID>
```

### 4-3. D2：ENS の場面で使うコマンド

```bash
# 名前の解決を、買い手と同じ経路で（読み取りのみ）。窓口・受け取り先・資産・身元の JSON が出る
node scripts/register-seller.ts --name alice.fetchdog.eth --verify --rpc "$SEPOLIA_RPC_URL"

# 旧い受け取り先のとき、署名 0 回で止まる（実 402 を取り、ENS の受け取り先だけを差し替える。支出 0）
node scripts/live-scenarios.ts stale-payee

# EAC：著者に渡した権限と、渡していない権限の確認（読み取りのみ。著者のアドレスから書き込みを模擬）
node scripts/grant-eac.ts --name alice.fetchdog.eth --author <著者のアドレス> --rpc "$SEPOLIA_RPC_URL" --check
```

`--check` の期待：窓口・価格は `allowed`、身元の 2 項目・受け取り先・別の名前の記録は `refused`（6 行すべて `OK`）。

著者が**実際に**自分の窓口を書き換える操作を撮る場合（未実施。事前に 1 回通しておく）：

```bash
# 値は今と同じにする（何も変わらない）。AUTHOR_PRIVATE_KEY は著者の鍵の環境変数（画面に出さない）
cast send 0x40E8F2cE0D6F6A882D5eAD7AdEbF36f761682cbF \
  "setText(bytes,string,string)" \
  0x05616c696365086665746368646f670365746800 \
  "agent-endpoint[mcp]" \
  "https://fetchdog-seller-mcp.avp-104-106-107-a78.workers.dev/mcp" \
  --rpc-url "$SEPOLIA_RPC_URL" --private-key "$AUTHOR_PRIVATE_KEY"

# 書いたあとも、名前が解決できること
node scripts/register-seller.ts --name alice.fetchdog.eth --verify --rpc "$SEPOLIA_RPC_URL"
```

### 4-4. 収録の直前（T079）

```bash
# 公開 API・販売 MCP・Web の応答（読み取りのみ）
curl -s https://fetchdog-api.avp-104-106-107-a78.workers.dev/health
curl -s -o /dev/null -w "%{http_code}\n" https://web-one-orpin-42.vercel.app/

# 署名の直前まで通ること（支出 0）
node scripts/smoke-live.ts

# 買い手の USDC 残高（10000 以上）
curl -s "https://testnet.mirrornode.hedera.com/api/v1/accounts/$BUYER_ACCOUNT_ID/tokens?token.id=0.0.429274"
```

## 5. 収録の当日の手順

1. **前日までに**：`pnpm check` が通ること、`node scripts/live-scenarios.ts consult all` と `stale-payee`（署名 0・支出 0）、収録用の買い手の USDC 残高（0.01 以上）、Blocky402 の応答、ライブデモが、ログインなしのクリーンなブラウザで動くこと（T079）。
2. **環境**：収録用の `.env`（新しい買い手の ID と鍵）を読み込んだ**新しいシェル**で撮る。`echo "$BUYER_ACCOUNT_ID"` で、**ID だけ**確認する（鍵は出さない）。画面に、`.env` や鍵が映らないようにする。
3. **画面**：720p 以上で、文字が読める大きさ（ターミナルは 18pt 以上）。通知を切る。
4. **順番**：D1 の場面 2〜3 を撮る → 場面 4〜5（本番の購入、1 回だけ）→ 場面 6（見送り）→ 場面 1 と 7（図と URL）。購入は 1 回きりなので、**場面 4〜5 を最後まで通したテイクを、先に撮る。**
5. **失敗したとき**：購入の途中で止まったら、`smoke-live.ts --redeem <取引 ID>` で払わずに読み直せる。取引が通っていれば、撮り直しで二重に払うことはない（同じ買い手は、同じ版を、もう買えない）。

## 6. 提出前のチェック（動画）

- [ ] 2〜4 分、720p 以上、本人の声、早送りなし
- [ ] 画面に鍵・`.env`・RPC のキーが映っていない（映ったら、撮り直し、鍵は取り替える）
- [ ] HashScan の取引と、ENS の記録が映っている
- [ ] 見送りの場面で、「署名 0・支出ゼロ」が見える
- [ ] 外部の初見質問は、実数か、「デモ用の例」の表示のどちらか
- [ ] ライブデモの URL と GitHub の URL を、提出フォームに入れる（`submission.md`）
