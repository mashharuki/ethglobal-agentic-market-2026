# FetchDog quickstart

**English** · [日本語](quickstart.md)

[README](../README.md) · [Technical guide](technical-details-en.md)

## Try it in a browser

1. Open an article in the [live demo](https://web-one-orpin-42.vercel.app/?lang=en) to see its free preview and price.
2. Choose **Verify author** from the menu and look up `alice.fetchdog.eth`. You can see the seller’s endpoint, receiving account, and payment asset before signing in.
3. To buy in the browser, use the purchase button on the article page and sign in with Privy. Articles are priced in test USDC on Hedera Testnet.

## Buy an article from Claude Code

The hosted buyer MCP is called `fetchdog-cloud`. Set a budget in your **browser**, connect from your **terminal**, then send prompts in **Claude Code**. You can use the hosted service without a local FetchDog server or a copy of this repository.

Open a terminal in the project where you want to use Claude Code and check that it is installed. First-time users can follow the [Claude Code quickstart](https://code.claude.com/docs/en/quickstart).

```sh
claude --version
```

### 1. Approve a budget in your browser

1. Open [Connect with AI](https://web-one-orpin-42.vercel.app/?buyer&lang=en) and sign in with Privy. On your first visit it creates a wallet and displays your address.
2. Enter **0.01** test USDC as your total budget for the next 15 minutes to try one demo purchase. If the wallet has never held test USDC, allow the one-time USDC association. Your wallet pays that network fee in test HBAR.
3. Choose **Approve budget**, sign, and select **Copy connection command**. Approving costs no article fee. If **Allow purchases after closing this tab** is available, select it before approval. You can then close the tab after copying the command. In browser mode, keep the tab open through payment. Call `stop_session` in Claude to end either session early.

### 2. Connect from your terminal

Paste the copied command directly into the shell you opened earlier. It contains a short-lived token that can use your approved budget. Start Claude Code in the same directory, restarting it if it was already open.

```sh
claude
```

In the **Claude Code conversation**, enter the following command and check that `fetchdog-cloud` is connected.

```text
/mcp
```

### 3. Check your wallet

```text
Call FetchDog’s wallet_status. Show my Hedera Testnet deposit address, HBAR and
test USDC balances, USDC association status, and remaining budget. If my
balance is too low, give me the faucet link.
```

You need both a funded wallet and an approved budget. Get test HBAR from the suggested faucet. If USDC is not yet associated, send this prompt.

```text
Use FetchDog’s associate_usdc to associate this wallet with test USDC.
If you get a job ID, poll job_status until it finishes, then show wallet_status.
```

If your balance is below 0.01 test USDC after association, select **Hedera Testnet** at the suggested USDC faucet and fund your deposit address. Repeat the balance check to confirm receipt.

### 4. Ask the seller a question for free

This example asks about a build error. The demo article covers a runtime error, so the expected spend is zero.

```text
Use FetchDog’s search_articles to find “NoPermission”. For the article on
cancelTimeLockExecution, use ask_scope to ask the seller MCP whether it also
covers the build-time type error TS2345. Show the title and the seller’s
answer. Do not buy anything.
```

### 5. Buy one article that matches your question

Here the problem occurs at runtime. The hosted buyer’s `assess_and_buy` can start a purchase when the conditions match.

```text
I’m using @bloxchain/sdk 2.0.2. With the owner wallet, simulating
cancelTimeLockExecution(13n) returns NoPermission at runtime. I don’t have
the permissions list. What should I check next?

Search FetchDog. If the free preview answers this, use it. If you need the
full text, use assess_and_buy to check the match. Buy at most one article
for at most 0.01 test USDC. If you get a job ID, check job_status for the
result. Give me the line that supports your answer, the version, and the
transaction ID.
```

When finished, choose **Stop** in the browser. If the 15 minutes expire or you want to change your budget, remove the old connection in the same project, approve a fresh budget, and run the new connection command.

```sh
claude mcp remove --scope local fetchdog-cloud
```

If you disconnect during payment, check the transaction list before trying to buy again. [Demo inputs](demo/inputs/README-en.md) · [Original test log (Japanese)](demo/test-log.md)

## Publish as an author

Open the author page from the menu and sign in with Privy. On your first visit, register your author name and associate the receiving account with USDC. Choose **New post**, enter the title, topics, and Markdown body, review the free excerpt, and save. The version goes on sale once the operator records its hash on HCS and the API verifies it.

## Use the local buyer MCP with Claude Code or Codex

1. Clone the repository and run `pnpm install`. Use a dedicated Hedera Testnet ECDSA account. Associate it with test USDC (`0.0.429274`) using `node scripts/associate-token.ts --key-env <KEY_VARIABLE_NAME> --execute`, then fund it with at least 0.02 test USDC from the Circle faucet.
2. In your shell, set `SEPOLIA_RPC_URL`, `HEDERA_MIRROR_NODE_URL`, `API_BASE_URL` (the public API), `BUYER_ACCOUNT_ID`, and `BUYER_PRIVATE_KEY`. Keep their values out of the repository.
3. Register the server in Claude Code’s `.mcp.json` or under `[mcp_servers.fetchdog-buyer]` in Codex’s `~/.codex/config.toml`. Both configuration blocks are in the [local buyer setup and prompt](demo/buyer-prompt-en.md).
4. Supply the error, related code, and a budget of 0.01 test USDC. The local buyer extracts facts and calls `assess_article`. Its four outcomes are `buy`, `skip`, `ask_one`, and `answer_free`. Only `buy` proceeds to payment. The [demo fixtures](demo/inputs/README-en.md) exercise all four.

## Development setup

From the repository root, use the Node version in `.nvmrc` and pnpm 10.

```sh
pnpm install
pnpm check
```

Run `pnpm api dev`, `pnpm seller-mcp dev`, and `pnpm web dev` in separate terminals. Load local sample articles with `pnpm seed:fixture`. [Environment and configuration](technical-details-en.md#development-environment)
