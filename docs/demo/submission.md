# 提出フォームの文面（D5、下書き）

ETHGlobal の Hacker Dashboard に貼る文面。**審査員向けなので英語で書いてある。** 日本語の部分は、あなた（提出する人）へのメモ。フォームの欄の名前と文字数の上限は、提出の画面で必ず確かめて、この下書きを合わせる（2026-12-05 時点では、実際のフォームを見ていない）。

提出の期限：2026-12-06 12:00 EST（日本時間 12/7 02:00）。内部の目標は 12/6 23:00 JST。

## 1. プロジェクト名

FetchDog

## 2. 一行の説明（Short description、100 文字以内。94 文字）

> Your AI pays a tech author only if their article fits your error. Otherwise: no signature, $0.

## 3. 説明（Description、280 文字以上）

> FetchDog is a product that puts real added value back into what engineers publish, and brings back the fun and the value that technical writing used to have.
>
> Generative AI has greatly increased the number of tech blog posts on Qiita, DEV and elsewhere. More posts is not a bad thing in itself. But the same content at the same level of quality is being mass-produced, and many people are fed up with it. The effect goes beyond blogs. People are starting to ask what the point of tech conferences and engineer communities is. If AI can do everything, why bother with a conference or a blog?
>
> Some authors now say outright that they wrote a post by hand.
>
> I think the root of the problem is that the barrier to publishing has dropped sharply. And once a post is published, AI agents search it and read it in bulk for free, and it feeds into other people's output. Technical knowledge is being sold off for nothing. That is why people are fed up.
>
> I built FetchDog as my answer to that.
>
> Here is how it works. The author writes a normal Markdown post, sets a price, and picks one or two lines to show for free. The reader's AI (Claude Code) compares those lines with the reader's own error and code. Then it does one of four things: answer from the free lines, ask one question, buy, or skip. If it buys, it pays the author 0.01 test USDC over x402 on Hedera Testnet, gets the full text, and quotes the line that answers the question. That line is checked against the exact version that was sold.
>
> In the demo, one author publishes one post about moving a vinext app to Cloudflare Workers. A reader's AI is asked how the author set it up. The free lines match the question but do not include the steps, so it buys once and quotes the answer. In a fresh session, the AI is asked something the free lines already answer, so it answers and spends nothing. If a question does not fit the post, for example a build error when the post only covers runtime failures, the AI skips it and signs nothing. On a real manuscript, four different questions gave four different outcomes in each of five runs.
>
> ENS is how the buyer finds the author. Each author has a subname like alice.fetchdog.eth on Sepolia. From that name alone, the buyer reads the seller's endpoint, the payee address, the asset the author wants, and the author's ERC-8004 agent identity, which points back to the name. Just before signing, it checks that the payee in ENS, the payee in the agent registry and the payee in the 402 response are the same account. If one is different, it stops without signing. Nothing is hardcoded. Every value is read from ENS at the time of use.
>
> The reader's code and error text stay in their own Claude Code session. Only search terms and the few facts needed to check a match are sent out. A buyer who lost the connection after paying can get the same version again for free by signing a one-time challenge.
>
> Live demo (no login): https://web-one-orpin-42.vercel.app/

## 4. どう作ったか（How it's made、280 文字以上）

> Overview. It is a pnpm TypeScript monorepo. The API is Hono on Cloudflare Workers (D1 for the ledger, a private R2 bucket for paid text), and it is also the x402 resource server. A seller MCP (Cloudflare Agents SDK) answers questions about what an article covers. The buyer MCP is hosted on Workers too: the user approves a budget in the browser with a Privy wallet, then connects Claude Code to it. There is also a local stdio version that uses your own key. The web app is React and Vite on Vercel. API types are generated from OpenAPI and checked in CI.
>
> ENS (Sepolia, ENSv2). There is one parent name and one subname per author, and each subname has its own PermissionedResolver. The records are agent-endpoint[mcp] and agent-context (ENSIP-26), addr with coinType 0x80000128 (this is how I write Hedera Testnet as EVM chain 296, ENSIP-11), payment-preference (ENSIP-31, ERC-7930), and agent-registration[...] (ENSIP-25), which links the name to an ERC-8004 identity. With EAC, the author can edit only the endpoint and price records. The payee, asset and identity records stay with the operator, so an author cannot send payments somewhere else. I tested both the allowed and the refused writes on the deployed resolver. The web page uses the same resolution code as the buyer, so judges see what the buyer sees.
>
> The hacky part. Sepolia's ENSv2 is older than the main branch of ens-contracts-v2. The resolver takes a DNS-encoded name (setText(bytes,string,string)), and calling text(bytes32,...) directly reverts. It took me a while to work out why. I read the deployed bytecode and the verified source, wrote the scripts against the real ABI, and read records through resolve(name, data).
>
> Payments (x402 on Hedera). The API creates an order before anything is signed. The order fixes the buyer, version, hash, price, asset, network and payee. When the payment comes in, the API verifies it, checks that the stored text still matches its recorded hash, saves recovery data, settles through the Blocky402 facilitator, and only then records the purchase and returns the text. The stock Hono x402 middleware settles after the handler runs, so I wrote this order myself on top of @x402/core. Two simultaneous purchases of the same version by the same buyer ended in one transfer on the public testnet.
>
> Hedera Consensus Service. The SHA-256 of each published version goes to an HCS topic. A version cannot be sold until I read the record back from the Mirror Node and it matches. This way a quoted line can be checked against a public record instead of trusting our server. The write key stays on my machine, not on the Worker.
>
> How the AI decides. Claude Code reads the free lines against the reader's question. Plain code then checks the quoted evidence, the article version, the price and the remaining budget before any purchase is allowed. For the older structured articles, fixed rules compare facts extracted locally with the author's conditions.
>
> Process. I built this with Claude Code and Codex using Spec Kit. The specs, plans, tasks, research notes and prompts are all in the repo (specs/, .specify/, AGENTS.md, docs/demo/buyer-prompt.md). pnpm check runs type generation, typecheck, Biome, Knip, jscpd, Vitest, the build, Wrangler dry-runs and a Newman suite against a local Worker.
>
> Not verified: other ENSIP-31 apps may not read my chain 296 form of Hedera as Hedera. A purchase through the hosted buyer MCP from an interactive Claude Code session worked once on the public deployment (Hedera tx 0.0.7162784-1796543694-446123265); I have not tried other accounts or the failure cases there. Everything runs on testnets. Trust assumption for the hosted buyer: after a reader approves a budget, FetchDog's server can sign hashes with the reader's Privy wallet until the budget expires. The budget, payee and price limits, and for the reader-only wallet also the 15-minute expiry, are enforced by FetchDog's server code, not by the Privy policy, because the purchase hash is not known when the budget is approved. The local stdio buyer signs with the reader's own key and needs no such trust.

## 5. 使った技術（タグの欄）

ENS (ENSv2, EAC, ENSIP-11/25/26/31), Hedera (x402, HCS, Mirror Node, ERC-8004), Cloudflare Workers (D1, R2, Agents SDK), MCP, TypeScript, Hono, viem, React, Vite, Vercel, Privy, Claude Code

## 6. パートナー賞の選択（最大 3 つ）

| 賞 | 選ぶか |
|---|---|
| **ENS — Best Integration of AI Agents with ENSv2** | **選ぶ（本命）** |
| Hedera の 3 賞、Uniswap、Tachi、Bloxchain | 選ばない（`.claude/rules/ehtglobal.md`「狙わない賞」。統合を足していない） |

### ENS の必須条件と証拠

| 必須条件 | 証拠 |
|---|---|
| ENS がエージェントの身元と見つけやすさを良くしている（見た目だけではない） | 買い手は、ENS の名前だけから窓口・受け取り先・資産・身元を引き、署名の前に 3 項目（ENS → 登録簿、登録簿 → ENS、財布の一致）を確かめる。食い違えば署名 0 回で止まる（`tests/integration/buy-article.test.ts`、実機の疎通は `docs/demo/test-log.md`） |
| 名前が Sepolia で登録され、解決できる | `alice.fetchdog.eth`（親 `fetchdog.eth`）。解決の結果は README の表と、ライブデモの画面 |
| デモが実際に動く（値の決め打ちなし） | 実際の購入を、実 ENS → 実販売 MCP → 実 402 → Hedera の着金 → 本文で通した（`docs/demo/test-log.md`）。値は毎回 ENS から引く |
| 動くライブデモのリンク | https://web-one-orpin-42.vercel.app/ （ログイン不要） |

### ENS 賞の追加欄（フォームの「Prize」セクション。2026-12-06 作成）

**How are you using this Protocol / API? — 「Please add a sentence or two on why you're applicable for this prize.」**

> Every article author gets an ENSv2 subname (alice.fetchdog.eth). From the name alone, the buyer's AI finds the MCP endpoint, the Hedera payee, the payment asset and an ERC-8004 agent identity that points back to the name. If these records disagree, the buyer signs nothing.

**Please add more details（20 文字以上）**

> Registered on Sepolia (ENSv2): the parent name is fetchdog.eth, and each author gets a subname such as alice.fetchdog.eth with its own PermissionedResolver.
>
> Records used: agent-endpoint[mcp] and agent-context (ENSIP-26); addr with coinType 0x80000128, which is Hedera Testnet written as EVM chain 296 (ENSIP-11); payment-preference (ENSIP-31, ERC-7930), the asset the author wants to be paid in; and agent-registration[registry][agentId] (ENSIP-25), which links the name to ERC-8004 agent #234. The registry file points back at the ENS name.
>
> EAC: the author can write only agent-endpoint[mcp] and the price record. The payee, asset and identity records stay with the operator, so an author cannot redirect payments. I tested both sides on the deployed resolver: the allowed writes pass, and writes to agent-context, agent-registration, the payee address and another name's resolver are refused.
>
> Nothing is hardcoded. Before every signature the buyer reads ENS again and checks four things: the ENS name points to the registry entry, the registry entry points back to the name, the payee in ENS matches the agent wallet in the registry and the payee in the x402 402 response, and the asset and network match what ENS says. If any of them differs, the buyer signs nothing. This is covered by integration tests, and I also tried a stale payee against the public deployment.
>
> The web demo page uses the same resolution code as the buyer and shows each check, read live from ENS, before a purchase. I completed a real purchase on the testnets: ENS, seller MCP, x402 payment on Hedera, article text.

**Link to the line of code where the tech is used（http/https の URL。コミット b0c0c82 に固定した permalink）**

- メイン（買い手が ENS から全値を読む）：`https://github.com/mashharuki/ethglobal-agentic-market-2026/blob/b0c0c82bd2ca695c075b94ceba29bb88614ca61d/packages/shared/src/ens.ts#L128`
- 署名前の ENS 照合：`https://github.com/mashharuki/ethglobal-agentic-market-2026/blob/b0c0c82bd2ca695c075b94ceba29bb88614ca61d/packages/shared/src/buying/preflight.ts#L39`
- 著者の ENS レコード書き込み：`https://github.com/mashharuki/ethglobal-agentic-market-2026/blob/b0c0c82bd2ca695c075b94ceba29bb88614ca61d/scripts/lib/ensv2.ts#L121`
- EAC で委任するキー：`https://github.com/mashharuki/ethglobal-agentic-market-2026/blob/b0c0c82bd2ca695c075b94ceba29bb88614ca61d/scripts/lib/ensv2.ts#L175`

**How easy is it to use the API / Protocol? (1–10)**

提案：**6**（ENSv2 のモデルは良いが、Sepolia の実機が main と違う版で、ABI を実機から逆引きする手間があった）。最終的にはあなたの実感で決める。

**Additional feedback for the Sponsor（30 文字以上）**

> What worked: ENSIP-25, 26 and 31 gave me a standard way to say what a name is, where its endpoint is, and how it wants to be paid. Per-name PermissionedResolvers with EAC did what I needed: the author edits the endpoint and price, and the payee stays locked.
>
> What was hard:
> 1. Sepolia's ENSv2 is older than ens-contracts-v2 main. text(bytes32,...) on the resolver reverts, setText takes a DNS-encoded name, and reads have to go through UniversalResolverV2.resolve(name, data). I only found this by reading the deployed bytecode and the verified source. A short note on how the Sepolia deployment differs from main would have saved me hours.
> 2. I could not find the EAC role bit values or the argument order for grantRoles / hasRootRoles documented anywhere. I confirmed them from the verified source on Blockscout.
> 3. ENSIP-31 payment-preference and ERC-7930 have few worked examples, especially for chains other than Ethereum. I wrote Hedera Testnet as EVM chain 296 (coinType 0x80000128) and could not check whether other ENSIP-31 clients read that as Hedera. Test vectors or a reference client would help.
> 4. In JavaScript the coinType has to be computed with BigInt, or it goes negative. One line about that in ENSIP-11 would help.

注意：EAC の allowed / refused は `docs/demo/test-log.md` の S6（`--check`、書き込みの模擬）に基づく。「stale payee」は S7（署名 0 回）に基づく。提出前に、実行日と対象が文面と合っているか確認する。URL の行番号は、`ens.ts` などを編集すると、コミット固定でない場合ずれる（上は permalink なのでずれない）。

## 7. リンク

| 欄 | 値 |
|---|---|
| GitHub（公開リポジトリ） | **（あなたが公開してから URL を入れる）** |
| ライブデモ | https://web-one-orpin-42.vercel.app/ |
| デモ動画（2〜4 分、720p 以上、本人の声） | **（収録後に URL を入れる。T076・T077・T079）** |
| スライド | **（作成後。T077）** |

## 8. AI の利用の開示（Describe how AI tools were used。提出物に必須）

> I used three AI tools: Claude Code (Anthropic), Codex (OpenAI) and Claude in the claude.ai app. No secret key or private value was shown to any of them.
>
> Claude Code was my main coding assistant, with spec-driven development (GitHub Spec Kit). It wrote the spec, plan, tasks, research notes, data model and API contracts for the first feature (specs/001-verified-line-purchase/). Then it wrote most of the code under my direction: the Hono API and x402 flow, the seller MCP, the buyer MCP, the web app, the shared packages, the operator scripts for ENS, ERC-8004 and HCS, and the unit, integration and Newman tests. It also wrote AGENTS.md so every session works the same way. What it found along the way, for example that Sepolia's ENSv2 ABI differs from main, is recorded in research.md and tasks.md.
>
> Codex worked on the excerpt-based purchase feature (design in specs/002-excerpt-purchase/, implementation, regression tests and evaluation on real manuscripts), the author registration flow (API, page and tests on a simulated network; specs/003-author-registration/), the architecture diagrams and flow animation, parts of the web UI, and the first version of the README.
>
> Claude in the claude.ai app helped me check the work against the hackathon rules and prize requirements, and helped me draft and edit this submission text. I checked each claim against the repository and test log.
>
> The product also uses AI at runtime. The buyer's Claude Code reads a free article excerpt against the developer's error and code, extracts structured facts for the older articles, and decides whether to answer, ask, buy or skip. Plain code, not the AI, then checks the quoted evidence, article version, price, budget, ENS records and payee before anything is signed. The instruction given to that AI is in docs/demo/buyer-prompt.md.
>
> What I did myself: chose the idea and the prize target; approved the specs, every dependency and every change of scope; ran every action that touches a public network (name registration, key custody, deployment, payments); prepared the demo inputs and script; recorded the demo in my own voice (no TTS or AI voice-over); and reviewed the results.
>
> Where to look: specs/, .specify/, AGENTS.md and docs/demo/ hold the specs, plans, tasks, prompts and test logs. The README separates new work (all of it written after the hackathon started) from reused libraries and reference-only material (no earlier code was copied).

注意：動画は本人の声で収録すること（ルール）。本文の「wrote the demo narration」「recorded ... own voice」は、実際にそうしたときだけ残す。

## 9. 確かめていないこと（正直に書く）

> Not verified: other ENSIP-31 apps may not read my chain 296 form of Hedera as Hedera. Sepolia's ENSv2 is older than main, so I do not use some newer features. A purchase from the web page with a Privy wallet worked once on the public testnets, but I did not try other accounts or the failure cases. A purchase through the hosted buyer MCP from an interactive Claude Code session worked once on the public deployment (Hedera tx 0.0.7162784-1796543694-446123265). An article posted from the author page is saved but cannot be sold until an operator script records its version hash on HCS, and that script is not connected to the page. Everything runs on testnets. Trust assumption for the hosted buyer: after a reader approves a budget, FetchDog's server can sign hashes with the reader's Privy wallet until the budget expires. The budget, payee and price limits, and for the reader-only wallet also the 15-minute expiry, are enforced by FetchDog's server code, not by the Privy policy, because the purchase hash is not known when the budget is approved. The local stdio buyer signs with the reader's own key and needs no such trust.

## 10. 提出の前に、あなたが確かめること

- [ ] フォームの実際の欄と文字数の上限に、上の文面を合わせた
- [ ] リポジトリを公開し、README・`specs/`・`.specify/`・プロンプトが含まれている（大会ルール：spec・プロンプト・計画の成果物をすべて含める）
- [ ] デモ動画が 2〜4 分・720p 以上・本人の声・早送りなし・スマホ撮影でない
- [ ] ライブデモのリンクが、クリーンなブラウザ（ログインなし）で動く
- [ ] パートナー賞に ENS を選んだ（最大 3 つの枠）
- [ ] 提出は 2026-12-06 23:00 JST までに（締切の 3 時間前）
