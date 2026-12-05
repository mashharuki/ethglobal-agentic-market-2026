# 提出フォームの文面（D5、下書き）

ETHGlobal の Hacker Dashboard に貼る文面。**審査員向けなので英語で書いてある。** 日本語の部分は、あなた（提出する人）へのメモ。フォームの欄の名前と文字数の上限は、提出の画面で必ず確かめて、この下書きを合わせる（2026-12-05 時点では、実際のフォームを見ていない）。

提出の期限：2026-12-06 12:00 EST（日本時間 12/7 02:00）。内部の目標は 12/6 23:00 JST。

## 1. プロジェクト名

FetchDog

## 2. 一行の説明（短い欄）

> Show your AI two free lines of a technical article. It can answer for free, ask what you need, or pay the ENS-identified author over x402 for the steps you need.

## 3. 説明（長い欄）

> **The problem.** When your code fails, a blog post that "looks relevant" can cost you an hour. Whether it applies depends on details the summary never states: the SDK version, the exact call, the permissions in place.
>
> **What FetchDog does.** Authors write ordinary Markdown, add up to five topics and choose one or two lines from the draft to show for free. The buyer’s AI compares that preview with the reader’s question. If the preview answers it, the reader spends nothing. If the excerpt supports the topic and specific details are still needed, the AI can buy within budget and quote from the purchased version. It can also ask for clarification or skip. Existing structured troubleshooting articles support exact checks against local code.
>
> **The same two articles, two outcomes.** A runtime `NoPermission` error matches the article: the AI shows why it would buy and what it still cannot know, then pays once. The same call with a build error does not: the AI says the article only verified runtime failures, and signs nothing and spends nothing.
>
> **ENS is how the AI finds and trusts the author.** Each author is a subname (`alice.fetchdog.eth`) under one parent name. From the name alone, the buyer resolves the sales endpoint (`agent-endpoint[mcp]`), the payee (`addr` for Hedera as EVM chain 296), the asset it wants to be paid in (`payment-preference`), and an ERC-8004 identity linked in both directions (ENSIP-25). Before signing, the buyer checks that the ENS payee, the registry's agent wallet and the payee in the 402 are the same Hedera account. If any of them differ, it stops with zero signatures. Nothing is hardcoded: every value is read from ENS at the moment of use.
>
> **Versions are fixed on Hedera.** Each published version's body hash is recorded on HCS and read back from the Mirror Node before the version can be sold, so the line the AI quotes can be checked against a public record. A buyer who already paid can get the same version again without paying, by signing a one-time challenge with their own key.

## 4. どう作ったか（How it's made）

> **Architecture.** A pnpm monorepo: a Hono API on Cloudflare Workers (D1 for the ledger, a private R2 bucket for paid bodies) that is also the x402 resource server; a seller MCP (Cloudflare Agents `McpAgent`) that answers questions about an article's scope from its public excerpt or structured conditions; a buyer MCP that runs on the developer's machine over stdio and keeps code, error text and the signing key local; a React/Vite site on Vercel; and operator scripts. Types are generated from OpenAPI and checked in CI.
>
> **ENSv2 on Sepolia.** One parent name, one subname per author, each with its own `PermissionedResolver`. Records: `agent-endpoint[mcp]`, `addr` (coin type `0x80000128`), `payment-preference` (ENSIP-31, ERC-7930), `agent-registration[...]` (ENSIP-25) and `agent-context` (ENSIP-26, carries the ERC-8004 registry and agent id). The author's endpoint and price records are delegated with EAC; the payee, asset and identity records stay with the operator, so an author cannot redirect payments. The buyer's resolver code is shared with the browser page, so judges see the same resolution the buyer performs.
>
> **A hard part.** Sepolia's ENSv2 deployment is older than the main branch of ens-contracts-v2: the resolver takes a DNS-encoded name (`setText(bytes,string,string)`), not a node. We found this by checking the deployed bytecode and verified source, and wrote the scripts against the deployed ABI (research note R-17).
>
> **Payments (x402 on Hedera).** The API creates an order that fixes buyer, version, hash, price, asset, network and payee *before* anything is signed. Paying verifies the payment, checks that the stored body still matches its recorded hash, saves recovery facts, settles through the Blocky402 facilitator, and records the entitlement atomically; only then is the body returned. Concurrent purchases of the same version by the same buyer settle once, and a lost response is recovered through the redeem route (a one-time challenge signed with the buyer's ECDSA key, verified against the Hedera account's public key).
>
> **Deciding when to pay.** The buyer’s local AI interprets the free excerpt. Code checks the quoted evidence, article version, price and remaining budget before allowing an automated purchase. On an actual AgentCore and Privy manuscript, four questions produced four different outcomes in each of five local model runs. For the original structured articles, fixed rules compare locally extracted facts with the author’s conditions.
>
> **Quality gates.** One command (`pnpm check`) runs type generation check, typecheck, Biome, Knip, jscpd, Vitest, the build, Wrangler dry-runs and a Newman run against a real local Worker with a stub facilitator. CI runs it on every push; live-network checks run only from a manually started workflow.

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

## 7. リンク

| 欄 | 値 |
|---|---|
| GitHub（公開リポジトリ） | **（あなたが公開してから URL を入れる）** |
| ライブデモ | https://web-one-orpin-42.vercel.app/ |
| デモ動画（2〜4 分、720p 以上、本人の声） | **（収録後に URL を入れる。T076・T077・T079）** |
| スライド | **（作成後。T077）** |

## 8. AI の利用の開示（提出物に必須）

> We used Claude Code (Anthropic) as the main coding assistant with spec-driven development (Spec Kit): the spec, plan, tasks, research notes and contracts are in `specs/001-verified-line-purchase/`, the working rules in `AGENTS.md` and `.specify/`, and the instruction given to the buyer's AI in `docs/demo/buyer-prompt.md`. Claude Code wrote most of the code, tests and scripts under our direction. People decided the idea and the prize target, approved each dependency and each change to the spec, ran every action that touches a public network (name registration, key custody, deployment, payments), and prepared the demo inputs. No secret key was shown to the AI. At runtime, the buyer’s AI interprets public excerpts and identifies the requested details. For legacy troubleshooting articles, it extracts facts for deterministic matching. Codex helped implement and test excerpt publishing, the purchase decision and the citation flow, in addition to the overview animation and README. The new specification and plan are in `specs/002-excerpt-purchase/`. Reused work is separated from new work in the README (reference-only code was not copied).

## 9. 確かめていないこと（正直に書く）

> Not verified: whether other ENSIP-31 apps read our chain-296 representation of Hedera as "Hedera". Sepolia's ENSv2 is older than the main branch, so some newer ENSv2 features are not used. A purchase from the web page with a Privy wallet worked once on the public testnets; other accounts and the failure cases were not tried. An article posted from the author page is saved but not sellable: recording its version hash on HCS is done by an operator script that covers only the two demo articles, and we did not connect it to the page. Everything runs on testnets.

## 10. 提出の前に、あなたが確かめること

- [ ] フォームの実際の欄と文字数の上限に、上の文面を合わせた
- [ ] リポジトリを公開し、README・`specs/`・`.specify/`・プロンプトが含まれている（大会ルール：spec・プロンプト・計画の成果物をすべて含める）
- [ ] デモ動画が 2〜4 分・720p 以上・本人の声・早送りなし・スマホ撮影でない
- [ ] ライブデモのリンクが、クリーンなブラウザ（ログインなし）で動く
- [ ] パートナー賞に ENS を選んだ（最大 3 つの枠）
- [ ] 提出は 2026-12-06 23:00 JST までに（締切の 3 時間前）
