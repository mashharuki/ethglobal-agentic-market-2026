---
marp: true
theme: default
paginate: true
size: 16:9
style: |
  section { font-family: "Helvetica Neue", Arial, "Hiragino Sans", sans-serif; background: #faf6ee; color: #1b1b1b; padding: 48px 64px; }
  h1 { font-size: 54px; line-height: 1.12; margin-bottom: 12px; }
  h2 { font-size: 40px; border-bottom: 4px solid #3f9b80; padding-bottom: 6px; }
  li { font-size: 28px; line-height: 1.4; }
  table { font-size: 22px; }
  th { background: #e6f2ec; }
  code { background: #ece6d8; padding: 0 4px; }
  .small { font-size: 20px; color: #555; }
  .buy { color: #2c7a63; font-weight: 700; }
  .skip { color: #8a4b8a; font-weight: 700; }
  footer { font-size: 16px; color: #777; }
footer: "FetchDog — ETHGlobal Agentic Markets 2026 (testnets only)"
---

<!-- _paginate: false -->

# Pay the developer who verified your exact line.

An AI agent compares the author's **verification conditions** with your code, then **buys, asks, or skips**. When it buys, the money goes to the person who ran the experiment.

- Author found by an **ENSv2** name (`alice.fetchdog.eth`, Sepolia)
- Paid with **x402 on Hedera Testnet** (0.01 test USDC)
- Live demo: https://web-one-orpin-42.vercel.app/

<!-- ノート：冒頭 20 秒以内。自己紹介のあと、この一枚を見せる。 -->

---

## Why: knowledge is being sold for nothing

- Generative AI floods blogs with look-alike articles; good ones get buried
- AI agents read them for free and reuse them in other people's output
- "Hours of experiments to find why this call fails" earns the author nothing
- So: pay for **the line someone verified**, not for the volume of text

<!-- ノート：66 の 0 章（きっかけ）。Haruki の言葉を短くしたもの。 -->

---

## The promise

- A developer is stuck on an error and gives the AI a budget
- Before paying, the AI shows **what the article would let it check in this code** — and what it still cannot know
- It buys one article, then quotes the one line that separated failure from success
- It **skips** when the article does not apply, even for the same SDK

---

## Same article, same price, same SDK — different error

| | Error you have | Decision |
|---|---|---|
| S1 | Runtime `NoPermission` on `cancelTimeLockExecution` | <span class="buy">Buy</span> — 0.01 test USDC to the author |
| S2 | Build error (compiler type mismatch) around the same call | <span class="skip">Skip</span> — article verified runtime failures only; 0 signatures, 0 spend |

<span class="small">The decision is made by fixed rules over facts extracted from your error and code. Same input, same decision.</span>

---

## Four outcomes, not two

| Outcome | When |
|---|---|
| `buy` | Conditions match; reason, unknowns and price are shown first |
| `skip` | Out of scope (e.g. build error vs. a runtime-only article) |
| `answer_free` | The attached permission list already answers it |
| `ask_one` | Evidence is missing: ask **one** question before paying |

<span class="small">Verified live with Claude Code on the public API (no signature, no spend). Extraction was identical 5/5 for all four demo consultations.</span>

---

## ENS: how the AI finds and trusts the author

- One parent name, one **subname per author**, each with its own resolver
- From the name alone: endpoint `agent-endpoint[mcp]`, payee `addr` (coin type `0x80000128`), asset `payment-preference` (ENSIP-31)
- ERC-8004 identity #234 linked **both ways** (ENSIP-25); wallet = payee
- Mismatch before signing → **stop, 0 signatures** (tested on the public network)

<span class="small">Nothing hardcoded: every value is read from ENS at the moment of use.</span>

---

## EAC: authors edit their own listing, nothing more

- Author may write **endpoint** and **price** records only
- Payee, asset and identity stay with the operator → an author cannot redirect payments
- Checked on Sepolia: 2 writes allowed, 4 refused (identity ×2, payee, another name's resolver)

<span class="small">Not yet shown: the author writing a record with their own key.</span>

---

## Hedera: payment, versions, and re-reading

- **x402** order fixes buyer, version, hash, price, asset, payee *before* signing
- Verify → check stored body hash → save recovery facts → settle → record entitlement; only then the body
- Each version's body hash is on **HCS**, read back from the Mirror Node before it can be sold
- Paid once, re-read **without paying** by signing a one-time challenge

---

## What exists already (and what we did not find)

| Area | Existing products | Gap we aim at |
|---|---|---|
| One-time article payment | Crowded | Not a differentiator |
| AI picks from a catalog and buys | x402 Bazaar-style agents and others | Which endpoint to call |
| **Is this evidence valid for *my* code, before paying?** | Not found (2 searches, not exhaustive) | **Match conditions to local code; buy, ask, or skip** |

---

## Verified on the public testnets (2026-12-05)

- Live buy → body → quote verified against HCS → second attempt refused: [HashScan](https://hashscan.io/testnet/transaction/0.0.7162784-1796452578-142158873) (7.4 s)
- Two simultaneous buys: **one paid, one refused, one transfer** ([tx](https://hashscan.io/testnet/transaction/0.0.7162784-1796450528-019831808))
- Stale payee: **0 signatures**; re-read without paying: 0.9 s
- Gates: 322 tests, 57 Newman assertions, 9 quality gates in CI

<span class="small">HCS topic 0.0.11737434 · ENS parent tx 0x7d97…d503 · full log: docs/demo/test-log.md</span>

---

## Not verified yet

- Other ENSIP-31 apps may not read "Hedera" from our chain-296 representation
- Sepolia's ENSv2 is older than the main branch; newer features are unused
- Buyer MCP inside an interactive Claude Code / Codex session: rehearsal pending
- Outside developers' first-read questions: not collected (demo examples are labelled)

---

<!-- _paginate: false -->

## Try it

- **Live demo (no login):** https://web-one-orpin-42.vercel.app/
- **Name:** `alice.fetchdog.eth` (Sepolia, ENSv2)
- **Run it with your own AI:** README → "Try it with your own AI" (Claude Code / Codex)
- **Spec, plan, tasks, prompts:** `specs/`, `.specify/`, `docs/demo/buyer-prompt.md`
