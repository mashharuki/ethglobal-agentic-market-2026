# FetchDog

**English** · [日本語](README.ja.md)

**Let’s stop underselling our work.**

![FetchDog](docs/branding/icon-wide.png)

## Overview

FetchDog lets a reader’s AI browse technical articles and pay the author when it needs the full text. Authors write in Markdown and choose one or two lines to share for free. The AI quotes the words that match the reader’s question. If those lines answer it, the reader pays nothing. If the reader still needs something specific, such as the steps to reproduce a result, the buyer checks the author’s ENS name and the reader’s budget before paying through x402. The reader gets an answer with the line that supports it.

[Live demo](https://web-one-orpin-42.vercel.app/?lang=en) · [Quickstart](docs/quickstart-en.md) · [How the buyer decides from two lines](docs/technical-details-en.md#how-the-buyer-decides-from-two-lines)

## Why I built FetchDog

I miss what made technical blogging fun. Someone would try something, hit a snag, and write down the detail that finally made it work. That detail might save the next developer an afternoon.

Generative AI has made publishing much easier. On Qiita and DEV, I keep coming across posts with much the same wording and conclusions. Some authors now say explicitly that they wrote their posts by hand. I’ve heard the same question about meetups and conference talks: what’s the point of showing up if an agent can give you the answer?

Meanwhile, agents can read someone’s experiment for free and use it to produce the next post. I built FetchDog so that when a reader actually needs that experiment, the person who did the work can get paid.

## Demo and data flow

In the demo, one author publishes a post about moving a vinext app to Cloudflare Workers. Asked how the author set it up, the reader's AI sees that the free lines match but the steps are missing, so it buys once and quotes the answer. Asked something the free lines already answer, it pays nothing. If a question does not fit the post, the AI skips it and signs nothing.

![An author publishes an article and the buyer decides whether to pay](docs/images/flow/fetchdog-flow-en.gif)

[Interactive walkthrough](docs/images/flow/fetchdog-flow-en.html) · [Recorded purchase on HashScan](https://hashscan.io/testnet/transaction/0.0.7162784-1796434537-772146580)

## Architecture

![From a seller MCP quote to a Privy signature and an x402 payment to the author](docs/images/diagram/system-architecture-en.png)

[How ENS identifies the seller](docs/images/diagram/ens-discovery-en.png)

**Signing trust.** After budget approval, FetchDog’s server key can sign arbitrary hashes for 15 minutes under the legacy wallet delegation, and only FetchDog’s server code checks the budget, recipient, and price. The hosted reader wallet also relies on server code for the 15-minute cutoff because the server retains owner authority after expiry, while the local stdio buyer signs with your own key and requires no such trust.

We used Claude Code and Codex for implementation, tests, and diagrams. [What we built, reused, and used AI for](docs/technical-details-en.md#original-work-and-reuse)

## Submission names, contracts, and transactions (all testnet)

### ENS on Ethereum Sepolia (ENSv2)

| Item | Value |
| --- | --- |
| Parent name | [fetchdog.eth](https://sepolia.explorer.ens.domains/fetchdog.eth) |
| Demo author | `alice.fetchdog.eth` |
| Author name registration | [Sepolia Etherscan](https://sepolia.etherscan.io/tx/0x828b3a4dfa1ce2ccb5d3c2dc8c90e5c0af944439df02b399f8c71bdfe80c23e8) |

[ENS records, contract addresses, and transaction history](docs/technical-details-en.md#testnet-names-contracts-and-transactions)

### Public endpoints

| Service | URL |
| --- | --- |
| API (x402 resource server) | `https://fetchdog-api.avp-104-106-107-a78.workers.dev` |
| Seller MCP | `https://fetchdog-seller-mcp.avp-104-106-107-a78.workers.dev/mcp` |
