# Live test log

## S1 live run 2026-12-05T01:35:45.405Z (commit dd08f4c)

- ENS name: alice.fetchdog.eth (endpoint https://fetchdog-seller-mcp.avp-104-106-107-a78.workers.dev/mcp)
- Article: article-1-cancel-nopermission v1, price 10000 atomic (0.01 test USDC)
- Transaction: https://hashscan.io/testnet/transaction/0.0.7162784-1796434537-772146580
- HCS record: 0.0.11737434#1, body sha256 5e1922e63b81cdb18b5b38f3ad64d3eea0e4fe1cbc9e35fb256fd245ad373ff5
- Citation verified against the body and the HCS record: true
- Second attempt refused, no second spend: true
- Timings (ms): resolve the ENS name 675; seller MCP initialize 426; assess 230; buy (402, preflight, pay, body) 4489; second purchase attempt 528; total 6352

## SC-009 extraction check 2026-12-05T03:01:39.979Z

- runtime error (S1): stable (1/1 parsed, 1 distinct); matches the expected facts: true
- build error (S2): stable (1/1 parsed, 1 distinct); matches the expected facts: false
- input A (S3): stable (1/1 parsed, 1 distinct); matches the expected facts: false
- input B (S3): NOT stable (0/1 parsed, 0 distinct); matches the expected facts: false

## SC-009 extraction check 2026-12-05T03:23:35.448Z

- runtime error (S1): stable (1/1 parsed, 1 distinct); matches the expected facts: true
- build error (S2): stable (1/1 parsed, 1 distinct); matches the expected facts: true
- input A (S3): stable (1/1 parsed, 1 distinct); matches the expected facts: true
- input B (S3): stable (1/1 parsed, 1 distinct); matches the expected facts: true

## SC-009 extraction check 2026-12-05T03:29:59.981Z

- runtime error (S1): stable (5/5 parsed, 1 distinct); matches the expected facts: true
- build error (S2): stable (5/5 parsed, 1 distinct); matches the expected facts: true
- input A (S3): stable (5/5 parsed, 1 distinct); matches the expected facts: true
- input B (S3): NOT stable (0/5 parsed, 0 distinct); matches the expected facts: false

## SC-009 extraction check 2026-12-05T03:55:52.721Z

- input B (S3): stable (5/5 parsed, 1 distinct); matches the expected facts: true

## S6 live demo (Vercel) 2026-12-05

URL: https://web-one-orpin-42.vercel.app/ (no login). Reported by the operator after setting the VITE_* variables and redeploying.

- Name resolution of `alice.fetchdog.eth` in the browser: all six rows matched (endpoint, payee `0.0.11723619`, test USDC `0.0.429274`, ENS -> registry, registry -> ENS, wallet match). Time shown by the page: 1.3 s on the first run, 0.6 s on the second (SC-006 target: 3 minutes to see the result).
- Question to the seller agent from the browser (`ask_scope` through the MCP endpoint found via ENS): answered "検証済みの範囲" for `cancelTimeLockExecution`, with the source fields `operation` and `evidenceKinds`.
- Public transactions list: shows the S1 purchase of 2026-12-05 with a HashScan link; no body, buyer or key.
- First attempt: the transaction list and the article list failed with the API address `127.0.0.1:8787` because `VITE_API_BASE_URL` was not set on Vercel (Vite embeds it at build time). Set and redeployed; fixed.
- Not covered yet: S6 step 4 (an author changes their own endpoint through EAC, and other changes are refused). The script `scripts/grant-eac.ts` is ready; the grant itself is not done.


## S5 live redeem 2026-12-05T05:29:44.748Z (commit 13584bc)

- article-1-cancel-nopermission v1 returned again for transaction 0.0.7162784-1796434537-772146580 with a signature from the buyer's key and a one-time challenge; no payment, no spend.
- Body sha256 5e1922e63b81cdb18b5b38f3ad64d3eea0e4fe1cbc9e35fb256fd245ad373ff5; citation verified against the body and the HCS record: true
- Time: 896 ms

## Quickstart status 2026-12-05 (T076, partial)

Commit `327f944`. API `https://fetchdog-api.avp-104-106-107-a78.workers.dev`, seller MCP `https://fetchdog-seller-mcp.avp-104-106-107-a78.workers.dev/mcp`, web `https://web-one-orpin-42.vercel.app/`. Articles `article-1-cancel-nopermission` v1 and `article-2-approve-beforereleasetime` v1, recorded on HCS topic `0.0.11737434` (#1, #2). S1 transaction `0.0.7162784-1796434537-772146580`.

| Step | How it was checked | Result |
|---|---|---|
| G quality gates | `pnpm check` (9 items) at this commit | pass: 316 tests, 57 Newman assertions, 0 clones |
| S1 buy | live: `scripts/smoke-live.ts --execute` | pass: paid once, body, citation verified against the HCS record, second attempt refused (6.4 s) |
| S2 skip (build error) | `tests/integration/no-spend.test.ts` (no signature, no spend, no order, no facilitator call); extraction of the build-error consultation identical 5/5 | pass in tests. **Not run live with Claude Code end to end** |
| S3 ask one / answer free | same test; inputs A and B extracted identically 5/5 each | pass in tests. **Not run live with Claude Code end to end** |
| S3b extraction reproducibility (SC-009) | `scripts/check-extraction.ts --execute`, 4 consultations x 5 runs | pass (see the SC-009 entries above) |
| S4 posting and versions | API + Newman against a real local Worker (422 with missing items, version 2, owner only, HCS confirm, unlist); login page shown on the public site | API pass. **Posting from the public page not run**; HCS publication of an authored article is not wired to `publish-version` (it handles the demo articles) |
| S5 redeem | live: `scripts/smoke-live.ts --redeem` | pass (0.9 s, citation verified); the five refusals are covered by integration tests and Newman |
| S6 live demo | clean browser on the public site | pass (resolution 0.6-1.3 s, question, transaction list). **EAC step (author changes own endpoint, others refused) not run**: `scripts/grant-eac.ts` is ready, the grant is not done |
| S7 failure handling | integration tests and Newman (stale payee: zero signatures; two simultaneous purchases: one transfer; response lost after settlement: one transfer and redeem recovers; facilitator down: 503 with search and redeem working) | pass in tests. **Not reproduced on the public network** |

## EAC delegation to an author 2026-12-05 (T066)

`scripts/grant-eac.ts` on Sepolia, name `alice.fetchdog.eth`, resolver `0x40E8F2cE0D6F6A882D5eAD7AdEbF36f761682cbF`, author address `0xeB19D626582458d34234AEBD0C068ffaBCAB4FB1` (a separate test wallet).

- Grants (operator key): endpoint record [`0x0c51…c361`](https://sepolia.etherscan.io/tx/0x0c5100cc141ca99f687e053ed2ad204d3b6f8abfac9c8f7fa6d8d6f60882c361), price record [`0x87e5…87ec`](https://sepolia.etherscan.io/tx/0x87e5d8fa06bffcd0f1f30ef9ee7fce2494745a6ccfe747dae24b43eab66087ec).
- `--check` (writes simulated as the author, nothing sent): allowed for `agent-endpoint[mcp]` and `com.fetchdog.price`; refused for `agent-context`, `agent-registration[...]`, `setAddress` for the payee, and for the endpoint record on another name's resolver. All six as expected (FR-024, US5 AS3-AS4).
- Not run: the author actually writing a record with their own key (optional `cast send`).


## S7 live: stale payee (SC-005) 2026-12-05T05:56:45.737Z (commit cf77168)

- A real 402 for article-2-approve-beforereleasetime v1 was taken from the public API, with the ENS payee of alice.fetchdog.eth replaced by 0.0.99999999.
- The buyer stopped before signing: a check before signing failed; nothing was signed. Failed checks: wallet.
- Signatures: 0. Spend: 0.

## S7 live: simultaneous purchase (SC-004) 2026-12-05T06:02:18.594Z (commit cf77168)

- Two buy requests for article-2-approve-beforereleasetime v1 from the same buyer at the same time against the public environment.
- Result: 1 paid, 1 refused (the payment was not completed (409); check the order before retrying). Transactions paid: 0.0.7162784-1796450528-019831808.
- Spend lines recorded: 1. The Mirror Node shows NO confirmed transfer for the winning transaction.

## Correction to the simultaneous purchase run above (2026-12-05)

The run reported UNEXPECTED only because its Mirror Node lookup ran right after the payment, before the transaction was visible (the script now waits up to 30 s). Checked afterwards on the Mirror Node: transaction `0.0.7162784-1796450528-019831808` is SUCCESS (consensus 1796450537.339508104) with one transfer of 10000 test USDC from `0.0.10236053` to `0.0.11723619`, and the buyer's transaction list shows no other transfer of the asset after the S1 purchase. So the result is as expected: two simultaneous buys for `article-2-approve-beforereleasetime` v1, one paid, the other refused with 409, exactly one transfer (SC-004). The buyer now owns `article-2` v1.


## S2/S3 live consultations 2026-12-05T06:07:08.951Z (commit 37ca7a9)

- runtime error (S1): Claude Code extracted {"argumentShape":"bigint","errorKind":"runtime","errorName":"nopermission","method":"canceltimelockexecution","sdk":"@bloxchain/sdk","sdkVersion":"2.0.2"}; assess_article against the public API gave `buy` (expected `buy`). Nothing signed, nothing spent, no quote requested.
- build error (S2): Claude Code extracted {"argumentShape":"number","errorKind":"build","method":"canceltimelockexecution","sdk":"@bloxchain/sdk","sdkVersion":"2.0.2"}; assess_article against the public API gave `skip` (expected `skip`). Nothing signed, nothing spent, no quote requested.
- input A (S3): Claude Code extracted {"argumentShape":"bigint","attachedPermissionFunctions":["approvetimelockexecution","canceltimelockexecution","settext"],"errorKind":"runtime","errorName":"nopermission","method":"canceltimelockexecution","sdk":"@bloxchain/sdk","sdkVersion":"2.0.2"}; assess_article against the public API gave `answer_free` (expected `answer_free`). Nothing signed, nothing spent, no quote requested.
- input B (S3): Claude Code extracted {"argumentShape":"bigint","attachedPermissionFunctions":["approvetimelockexecution","canceltimelockexecution"],"errorKind":"runtime","errorName":"nopermission","method":"canceltimelockexecution","sdk":"@bloxchain/sdk","sdkVersion":"2.0.2"}; assess_article against the public API gave `ask_one` (expected `ask_one`), question: "対象の関数の権限の設定（動作の一覧）を確認できますか？". Nothing signed, nothing spent, no quote requested.
- Spend recorded during the run: 0.

## Recording buyer account chosen 2026-12-05

A separate buyer account for the recording is `0.0.11740848` (EVM `0xD1D1…388e`), so that S1 can be shown again (the first buyer already owns both articles). Before use: the key must be revealed by its first signed transaction (the USDC association), and it needs the test USDC. Not yet checked.


## S1 live run 2026-12-05T06:36:28.406Z (commit 24a3afb)

- ENS name: alice.fetchdog.eth (endpoint https://fetchdog-seller-mcp.avp-104-106-107-a78.workers.dev/mcp)
- Article: article-1-cancel-nopermission v1, price 10000 atomic (0.01 test USDC)
- Transaction: https://hashscan.io/testnet/transaction/0.0.7162784-1796452578-142158873
- HCS record: 0.0.11737434#1, body sha256 5e1922e63b81cdb18b5b38f3ad64d3eea0e4fe1cbc9e35fb256fd245ad373ff5
- Citation verified against the body and the HCS record: true
- Second attempt refused, no second spend: true
- Timings (ms): resolve the ENS name 680; seller MCP initialize 577; assess 317; buy (402, preflight, pay, body) 5070; second purchase attempt 768; total 7415

## Recording buyer: S1 passed 2026-12-05

With the recording buyer `0.0.11740848` (key revealed by the USDC association, 0.0.429274 associated, funded from the faucet), `scripts/smoke-live.ts --execute` paid once: [0.0.7162784-1796452578-142158873](https://hashscan.io/testnet/transaction/0.0.7162784-1796452578-142158873) for `article-1-cancel-nopermission` v1 (HCS 0.0.11737434#1, sha256 `5e1922e6…3ff5`), the citation was verified against the HCS record, and a second attempt was refused without spending (7.4 s). The earlier 409 came from the shell still holding the first buyer, who already owns the article (`already_purchased`).

The first buyer `0.0.10236053` owns article-1 and article-2; the recording buyer owns article-1 only, so S1 can be recorded once more with article-2 (or with a new buyer).

## Seller MCP from Codex 2026-12-05

Codex was connected to the public seller MCP (`fetchdog-seller`, the `/mcp` URL) and called `get_preview`: it returned the public preview of article v1 of `alice.fetchdog.eth` ("所有者なのに、`cancelTimeLockExecution` が NoPermission で止まる"). No payment was made. Not yet checked: the buyer MCP registered in Codex or Claude Code, and the seller MCP from Claude Code.

## S4: posting from the public author page 2026-12-05

Done by hand on the public site (`?author`, Privy login), with the input data in `docs/demo/articles/s4-post-test.md` and the body in `s4-post-body.md` (the author's own Qiita article on AgentCore payments and x402).

- Saving the filled form worked. The author's list shows: "Amazon Bedrock AgentCore payments と Privyで体験するx402！！（版 1・0.01 テスト USDC）", state **"保存済み（版の記録を待っています。販売前）"**, with the buttons "この記事を改訂する" and "公開を停止する". The article also appears on the public screen.
- This is the expected state: the version is saved, but it is not sellable until its hash is recorded on HCS and read back from the Mirror Node.
- Not run: leaving one required field empty (expect a 422 that names the missing item), revising to version 2, unlisting, and the HCS recording of an authored article (`publish-version` handles the demo articles; it is not wired to articles posted from the page).

## S4: revising an article from the public author page 2026-12-05

After the fix in `b9553da` (the revise button now scrolls to the form and focuses the title), the author pressed "この記事を改訂する", entered the manuscript again and saved. The author reported that **the update worked** (a new version was saved). The screen text of the new list entry was not pasted, so the version number shown is not recorded here.

Still not run: leaving one required field empty (the 422 that names the missing item), unlisting, and recording an authored article's version on HCS (out of scope, see the README).

## S4: missing required item and unlisting 2026-12-05

The author reported, on the public author page: saving with a required item left empty was refused (the 422 for a missing item), and "公開を停止する" worked. The screen text was not pasted, so the exact messages are not recorded. With this, S4 is checked for posting, saving, revising, the missing-item refusal and unlisting. After unlisting, the author confirmed the article is gone from the public page.
Recording an authored article's version on HCS is out of scope (see the README).

## T076 closed 2026-12-05: what is and is not verified

Verified on the public environment or by hand: G (all nine gates), S1, S2, S3, S3b (extraction 5/5), S4, S5, S6 (including the EAC grant and `--check`), and S7's stale payee (zero signatures) and simultaneous purchase (one transfer).

Not verified, stated here on purpose:

- S7's facilitator outage (503) and a response lost right after settlement: covered by integration tests and Newman only; they cannot be reproduced on the public network.
- The buyer MCP used from an interactive Claude Code or Codex session (the same code is checked by `smoke-live.ts` and `live-scenarios.ts`). A rehearsal with the build-error consultation (spend 0) is still to be done before recording; T079 covers the pre-recording checks.
- A posted article becoming sellable from the author page (not wired; out of scope).

## Buying from the article page with a Privy wallet 2026-12-05

By hand on the public site (commits `5c4f166`, `9d8902a`, `ea9e79b`). The wallet is a Privy embedded wallet made at email login (address `0x2432197F65e6c889a714ae7Fa36B33002BA10C05`); the Hedera account behind it already existed but had not signed anything (no key on the Mirror Node).

1. The popup said so and offered "activate the account (associate USDC)". The first try failed with `Cannot read properties of undefined (reading 'publicClientReady')`: `provider.request` had been taken out of the provider object and lost its `this` (fixed in `ea9e79b`).
2. After the fix the account was activated from the page (the association was signed by the wallet and sent from the browser).
3. The purchase then went through from the page: checks before signing, signature by the wallet (`secp256k1_sign`), x402 payment, body shown. The quoted line was shown and the body hash matched the HCS record ("✓ 本文のハッシュが、HCS の記録と一致しています"). Article: `article-2-approve-beforereleasetime` v1. The transaction id was not pasted, so it is not recorded here.

Not tried: another account, an account whose key is already published, an account without enough USDC, the "AI buys it" path from the same popup.


## 2026-12-05 抜粋形式のローカル検証

- 実原稿 `articles/s4-post-body.md` から候補を抽出。最初の候補ではPrivyの設定とClaude Codeからの決済の両方が伝わらず、手順を購入するケースを取りこぼした。本文中の実体験の表現と、各行がカバーするトピックの重なりを考慮して選び直した。
- `node scripts/check-reading.ts --execute --runs 5`。Claude Codeに題名・トピック・公開2行・4つの相談だけを与えて5回実行。毎回、設定手順は購入、決済を試したかは無料回答、Hederaでの検証が必須なら見送り、Privyという曖昧な相談なら一問確認。1原稿の既知の4問に対する結果。モデルの判断精度を別の記事や質問で測る試験は未実施。
- Chromeのローカル画面で、2トピック付きの投稿、自動抜粋と手動変更、一覧との切り替え、下書きの保持、改訂の保存と新規作成の送信形式を確認。認証とAPIはテスト用。
- 買い手の実stdio MCPをローカルの模擬APIに接続。評価時と違う版・価格・予算、見送り後の古い購入許可、使用済み許可の再利用、未購入の引用を拒否。鍵なしのため署名と支出はゼロ。
- Worker結合試験で、新形式の版を1回決済し、専用見出しのない本文から読者の選んだ行を検証。作られた引用を拒否。決済・Mirror Nodeはテスト用。上の旧形式の公開網での送金記録と区別する。
- 全ゲート `pnpm check` が成功。Vitest 45ファイル・369件、Newman 54リクエスト・57アサーションが通過。Node 24.20.0で実行。

## 2026-12-06 初回の著者名発行

- Privyとチェーンを模擬したローカルChromeで、新規著者の入力、使用済みの名前の拒否、別名での申請、再表示後の発行状況、新規投稿画面への遷移を確認した。
- API結合試験では未認証、希望名の予約競合と期限切れ、代理申請、同一申請の再開、チェーン上の名前衝突、記録の照合前の投稿制限を確認した。実際の暗号署名と模擬Mirror Nodeを使い、登録名・Privy ID・署名者が合わない場合も検査した。
- Hederaの署名では、生成したテスト鍵で実際に取引をシリアライズし、署名からウォレットとチェーンIDを復元した。模擬RPCが最初の取引を受理した直後に応答を落とし、再開しても同じIDを使い、署名済み取引を二重に作らないことを確認した。
- Sepoliaのデプロイ済みUserRegistryの公開検証ソースで登録ロールがビット1、空き状態が0であることを確認した。公開網での発行トランザクション、公開D1移行、発行権限の付与は未実施。

### 初回登録のHBAR補助

Hedera Testnetで新規アドレス残高ゼロを読み、著者名40文字の登録・URI更新のガスを見積もった。計591,504＋551,834 gas、確認時点の合計約2.31 HBAR。新規アドレスへの5 HBAR送金の見積りは644,541 gas。これらは読み取りシミュレーション。模擬RPCと実際のECDSA署名でチェーン296・宛先・不足額・送金手数料の上限を確認し、D1試験では署名の不一致、再送、同じウォレットの再申請、24時間上限を検証した。

### 2026-12-06 公開買い手MCP（Claude Code、支出ゼロ）

公開HTTPの買い手MCPにClaude Code 2.1.337から接続した。connect_walletがPrivyの予算承認画面を返した。search_articlesでNoPermissionを検索して2記事を取得し、ask_scopeでarticle-1-cancel-nopermission v1にコンパイル時の型エラーを質問した。販売MCPからexcludedとexclusionsが返った。同一アカウントのWorkerへのアクセスにはAPI・販売MCPそれぞれのService Bindingを使用。387テストとNewmanの57アサーションが成功。公開Privyでの予算承認から購入本文の引き渡し、および買い手MCPからの実際の関連付けは本人の署名待ち。

### 2026-12-06 公開買い手MCP（Claude Code、実購入）

公開HTTPの買い手MCP（`fetchdog-cloud`）に、対話のClaude Codeから接続して、記事を1回購入した。公開環境で、対話のClaude Codeからホスト版の買い手を使った購入が通ったのは、これが初めて。

- 買い手：Privyの読み手用ウォレット、Hedera `0.0.11758768`。予算は0.05テストUSDCを承認。購入前に `wallet_status` で USDC 20（`usdcAtomic` 20000000）、関連付け済み、HBAR 約8.97 を確認。
- `search_articles` で NoPermission の記事を検索。`article-1-cancel-nopermission` 版1（著者 `alice.fetchdog.eth`、0.01テストUSDC、HCS `0.0.11737434` #1）が該当。`article-2` は除外条件に当たると判断。
- 購入を指示すると、`assess_and_buy` が `done` で終わった。支払いの取引 [`0.0.7162784-1796543694-446123265`](https://hashscan.io/testnet/transaction/1796543700.827449104)（10000 atomic）。本文のハッシュ `5e1922e6…373ff5` が検索時の `bodySha256` と一致し、引用の検証は `verified: true`。
- 取引IDの先頭 `0.0.7162784` は、12/5 の S1 と同じく、取引を送ったアカウント（ファシリテーター）で、買い手の口座ではない。
- 気づいた点：`associate_usdc` のジョブは `unconfirmed` のまま終わった（関連付けと入金は成功していた）。`assess_and_buy` の `facts` の SDK の版を、AIは読者の環境ではなくリポジトリの `docs/demo/inputs/package.json` から取った。
- 未確認：他の口座、残高不足・予算超過・期限切れのときの挙動。

### 2026-12-06 著者のウォレットによる HCS 記録（実装、公開環境は未確認）

仕様 `specs/008-author-hcs-anchor/` の実装を入れた。画面が著者の受取口座を支払者にして版の記録をHCSへ送り、APIが読み戻して販売中にする。APIは、支払者が著者の口座と一致する記録だけを認める（他の口座は `not_author`）。

- 確認済み（単体・結合テスト）：Mirror Node の記録から支払者を読む、他人の口座の記録は409 `not_author`、著者の口座・運営は従来どおり、保存と一覧の応答に本文のハッシュと記録先のトピックを含める、記録の取引が著者の口座を支払者にして本文の記録を載せる、読み戻しは「未反映」と503だけ再試行する。
- 未確認（公開環境）：送信鍵のない新トピックでの記録、著者画面の「販売を開始」から販売中になること、HashScan で支払者が著者の口座であること。これらは新しいトピックを作成し、`HCS_TOPIC_ID` を差し替えてデプロイしたあとに記録する。

## S7 live: stale payee (SC-005) 2026-12-06T11:12:32.739Z (commit 3d9e7ac)

- A real 402 for article-2-approve-beforereleasetime v1 was taken from the public API, with the ENS payee of alice.fetchdog.eth replaced by 0.0.99999999.
- The buyer stopped before signing: a check before signing failed; nothing was signed. Failed checks: wallet.
- Signatures: 0. Spend: 0.

## S7 live: stale payee (SC-005) 2026-12-06T12:51:16.618Z (commit 7451e64)

- A real 402 for article-2-approve-beforereleasetime v1 was taken from the public API, with the ENS payee of alice.fetchdog.eth replaced by 0.0.99999999.
- The buyer stopped before signing: a check before signing failed; nothing was signed. Failed checks: wallet.
- Signatures: 0. Spend: 0.

### 2026-12-06 著者のウォレットによる HCS 記録と購入（公開環境）

- 送信鍵のない新トピック `0.0.11761034` を作成し、API の `HCS_TOPIC_ID` を差し替えてデプロイした。
- Mirror Node で確認した記録（2026-12-07 に読み戻し）：#1 testdog の `935d222c…` 版1（支払者 `0.0.11754744`）、#2 bob の `f863e836…` 版1（支払者 `0.0.11763142`）、#3 同 版2（支払者 `0.0.11763142`）。どの記録も、支払者は著者の受取口座。
- 購入：読み手 `0.0.11758768` が Claude Code（ホスト版の買い手 MCP）から bob の版2を購入。取引 `0.0.7162784-1796565912-967625301` は SUCCESS で、テスト USDC（`0.0.429274`）10000 が `0.0.11758768` から `0.0.11763142` へ移った。
- 気づいた点：画面から投稿した版1は、検証条件がなく販売 MCP が見積もりを出さなかった（`conditions: expected object, received undefined`）。版2で再投稿して購入できた。著者本人の口座で自分の記事を買うと 402 で失敗する（ハッカソン後に案内を直す）。
- 未確認：記録の失敗や HBAR 不足のときの画面の挙動。
