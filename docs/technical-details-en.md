# FetchDog technical guide

**English** · [日本語](technical-details.md)

[README](../README.md) · [Quickstart](quickstart-en.md)

## Selling a Markdown article

An author supplies a title, up to five topics, and a Markdown body. The editor suggests one or two lines for the free preview. The author can select different lines before saving. The default price is 0.01 test USDC. Articles that use the original structured verification conditions still work. An author can switch to an excerpt for a new revision while keeping earlier versions intact.

## How the buyer decides from two lines

Before paying, the reader can check two things: what evidence shows that the author tried the same task, and what the reader still needs after reading the excerpt. A line reporting a successful payment can answer “Did this work?” for free. A reader asking “How can I reproduce it?” may need the steps in the paid version.

1. **The author picks the evidence.** The editor looks at prose outside headings and fenced code blocks. It suggests up to two lines using signals such as a first-hand account (“I tried”) or a topic the author supplied. The author can override the selection. On save, FetchDog checks that every published line occurs in the body. [Excerpt selection and validation](../packages/shared/src/excerpt.ts)
2. **The buyer’s AI reads for meaning.** Claude Code compares the reader’s question with the title, topics, and public excerpt. It reports the reader’s goal (`goal`), whether the evidence supports the requirements (`fit`), and the exact words it used (`evidence`). It provides a `freeAnswer` if the public information suffices, or a concrete missing detail (`paidNeed`) if it needs the full text. [Buyer instructions](demo/buyer-prompt-en.md)
3. **The buyer MCP checks the proposed action.** An unclear goal can trigger one clarifying question. To proceed on a match, the AI must quote at least four characters that occur verbatim in the public excerpt. A free answer takes precedence. A purchase requires a stated information gap and a price within budget. Before signing, the buyer also checks the seller, quote, and available budget. [Decision rules](../apps/buyer-mcp/src/decision/excerpt.ts) · [Hosted purchase handler](../apps/buyer-mcp/src/hosted/worker.ts)

After purchase, the local buyer can use `cite_purchase` to verify a chosen line against the purchased version. [Excerpt purchase specification (Japanese)](../specs/002-excerpt-purchase/spec.md)

### One excerpt, four questions

The following lines were suggested from the [original demo article (Japanese)](demo/articles/s4-post-body.md). The English glosses explain the example. The buyer checks quotations against the original Japanese text.

> Wallet ProviderをPrivyでAgentCore paymentsの初期セットアップをしてみたよ
>
> 最終的にClaude Codeからx402決済して天気情報を呼び出してみたよ

The author says they set up AgentCore payments with Privy as the wallet provider, then paid through x402 from Claude Code to fetch weather data.

| Reader’s question | Decision | Evidence and remaining gap |
| --- | --- | --- |
| Did the author actually pay from Claude Code? | Answer for free | The second line reports a payment and the weather lookup. |
| How do I set up Privy and call a paid API from Claude Code? | Buy | The lines describe the same task and outcome. The setup steps are missing from the excerpt. |
| I need a procedure tested on Hedera. | Skip | Neither line identifies the network, a requirement for this reader. |
| Can you help me with Privy? | Ask one question | Does the reader need initial setup or instructions for making a payment? |

All four questions produced these outcomes in five runs with the same article and price. That checks repeatability on this example. Exact quotation is machine-checkable. Interpretation still depends on the AI, and the reader only discovers how complete the paid instructions are after purchase. [Evaluation log (Japanese)](demo/test-log.md#2026-12-05-抜粋形式のローカル検証) · [Reproduction script](../scripts/check-reading.ts)

## From author to reader

1. **Identify the seller.** The ENS records on `alice.fetchdog.eth` point to the seller endpoint, receiving wallet, payment asset, and ERC-8004 identity. EAC lets the operator delegate updates to the endpoint and price to the author.
2. **Pin the article version.** Record the SHA-256 of each published body on the Hedera Consensus Service (HCS). The version goes on sale after the API reads a matching record from a Mirror Node.
3. **Assess the fit.** For an excerpt, evaluate the reader’s goal, a quotation, and any missing instructions. For an older structured article, match facts extracted locally against its conditions. Both formats support four outcomes: answer for free, ask once, buy, or skip.
4. **Check before signing.** The ENS payee, registry wallet, and HTTP 402 destination must identify the same account. Check the advertised asset and network, both parties’ USDC associations, and the budget. A failed check stops the signature.
5. **Pay once.** Prepare the body and verify its hash before settling the x402 payment. Return it after settlement is confirmed. Concurrent purchases of the same version by the same buyer produce one transfer. The demo price is 0.01 test USDC on Hedera Testnet.
6. **Verify the citation.** A verified line must occur in the delivered version, whose hash must match the HCS record.
7. **Read the purchased version again.** After a disconnect or a later revision, the buyer can recover their version using the transaction and a signed, single-use nonce.

## Architecture

![Buyer, ENSv2, Workers, Hedera, and the payment path](images/diagram/system-architecture-en.png)

![Resolving the seller from an ENS name](images/diagram/ens-discovery-en.png)

Editable diagrams: [System architecture](images/diagram/system-architecture-en.drawio) · [ENS discovery](images/diagram/ens-discovery-en.drawio)

## Testnet names, contracts, and transactions

### ENSv2 on Ethereum Sepolia

| Item | Value |
| --- | --- |
| Parent name | [fetchdog.eth](https://sepolia.explorer.ens.domains/fetchdog.eth), held by the operator, expires 2029-12-04 |
| Seller agent | `alice.fetchdog.eth`; each author can have a separate subname |
| Endpoint, `agent-endpoint[mcp]` | `https://fetchdog-seller-mcp.avp-104-106-107-a78.workers.dev/mcp` |
| Payee, `addr` for coinType `0x80000128` | `0x326e3F24542507f2B8dc251dC7Da529C0C2B5972`, Hedera account `0.0.11723619` |
| Asset, `payment-preference` | Hedera Testnet USDC, token `0.0.429274` |
| Identity binding | ERC-8004 agentId `234`, linked through `agent-registration` and `agent-context` |

| Sepolia operation | Transaction |
| --- | --- |
| Create the UserRegistry for `fetchdog.eth` | [`0x6b9f…3a79`](https://sepolia.etherscan.io/tx/0x6b9f0c171925f0150ae83ddc9079a4175bf71dc147bced662264ace19e9f3a79) |
| Attach it with `setSubregistry` | [`0x2d79…7b4d`](https://sepolia.etherscan.io/tx/0x2d796fcedba13739c0fc70ef4b4429ba0935d1b6eeaf47c5cddb079e8e6d7b4d) |
| Set its parent with `setParent` | [`0x36ad…e880`](https://sepolia.etherscan.io/tx/0x36ade9757da3891a1eeb2840990095ddbacbc7da5d7f61b0558df50729d7e880) |
| Create the dedicated resolver | [`0x9043…37c0`](https://sepolia.etherscan.io/tx/0x9043200c12976dc009538aa13b5d35608e1d4b85722f9846ac09546b880037c0) |
| Register `alice.fetchdog.eth` | [`0x8284…23e8`](https://sepolia.etherscan.io/tx/0x828b3a4dfa1ce2ccb5d3c2dc8c90e5c0af944439df02b399f8c71bdfe80c23e8) |
| Write records without the endpoint | [`0x6a67…cb7f`](https://sepolia.etherscan.io/tx/0x6a6717aff365edfcb60498e98dc641282f7758597581dddfca4714b585c5cb7f) |
| Write records with the endpoint | [`0x90d2…676e`](https://sepolia.etherscan.io/tx/0x90d26d34e806f2d9bcdd11e6d86b0b93ed337bab2f8c0f93d47e62908aaa676e) |

The operator acquired the parent name through the Sepolia ENS app. The ETHRegistry registration event identifies the [relayed transaction](https://sepolia.etherscan.io/tx/0x7d970b8a58557d4c05f39b8b12cd8c3cde6d22744ceacbd6d612515a2767d503) at 23:15:12 UTC on 2026-12-04.

| ENSv2 contract | Sepolia address |
| --- | --- |
| ETHRegistry | `0xd4ebcbbdf463c9c45784603db0ddd499bc44a8b4` |
| VerifiableFactory | `0xda70306c98e97ece36f997a21368e53298572991` |
| UserRegistryImpl | `0x9bd8a88719068d09ecee662f36c0e3856708366a` |
| PermissionedResolverImpl | `0x115eb53f0c60696633855f90b138178fb40b2b2c` |
| UniversalResolverV2 | `0x24e1d8e068620b647ca097f961a61055f4f42d72` |

The Sepolia deployment uses an older ABI than the ens-contracts-v2 main branch, including `setText(bytes,string,string)`. [ENS deployment list](https://docs.ens.domains/learn/deployments/) · [Research note R-17 (Japanese)](../specs/001-verified-line-purchase/research.md)

### ERC-8004 identity on Hedera Testnet

| Item | Value |
| --- | --- |
| Identity Registry | `0x8004A818BFB912233c491871b3d84c89A494BD9e` on chain 296 |
| agentId | `234`; owner and agentWallet are `0x326e…5972` |
| Registration file update with ENS name | [HashScan transaction](https://hashscan.io/testnet/transaction/0x5f561da836b2286ecd6a2b656b33f883f84afe010ab9750ca66e49d923f9666d) |
| Registration file update with endpoint | [HashScan transaction](https://hashscan.io/testnet/transaction/0x2c339439341a75eb82e1cbb9d2affe35760e9c99f8bf8a643f052f9b29b2a61f) |

### Article version records on HCS

[Topic 0.0.11737434](https://hashscan.io/testnet/topic/0.0.11737434) was created for the submission. Message 1 records the body hash of version 1 of `article-1-cancel-nopermission`. Message 2 records version 1 of `article-2-approve-beforereleasetime`.

### Recorded purchase (S1, 2026-12-05)

The demo resolved the ENS name, received an HTTP 402 quote, paid 0.01 test USDC, retrieved the body, and verified a citation. The transfer moved 10,000 atomic units from `0.0.10236053` to `0.0.11723619`. [HashScan receipt](https://hashscan.io/testnet/transaction/0.0.7162784-1796434537-772146580) · [Timings and run log (Japanese)](demo/test-log.md)

## ENS record keys

Each author subname has a dedicated resolver. The buyer reads the current values from ENS for each purchase. [Record specification (Japanese)](../specs/001-verified-line-purchase/contracts/ens-records.md)

| Record | Type and key | Writer |
| --- | --- | --- |
| Seller endpoint | text `agent-endpoint[mcp]` (ENSIP-26) | Author via EAC |
| Default price | text `com.fetchdog.price` | Author via EAC |
| Payee | `addr`, coinType `0x80000128` (ENSIP-11) | Operator |
| Asset | data `payment-preference` (ENSIP-31, ERC-7930) | Operator |
| Identity binding | text `agent-registration[<ERC-7930 registry>][<agentId>]` (ENSIP-25) | Operator |
| Registry and agent ID | text `agent-context` (ENSIP-26, JSON) | Operator |

## Development environment

Use Node 26 (see `.nvmrc`) and pnpm 10. Keep values in an uncommitted local environment file or in Wrangler and Vercel settings.

```sh
pnpm install
pnpm check
```

The check regenerates types and checks for drift, then runs type checking, Biome, Knip, jscpd, Vitest, the Vite build, Workers dry runs, and Newman.

| Component | Environment variable names |
| --- | --- |
| Local buyer MCP | `SEPOLIA_RPC_URL`, `HEDERA_MIRROR_NODE_URL`, `API_BASE_URL`, `BUYER_ACCOUNT_ID`, `BUYER_PRIVATE_KEY`, optional `BUYER_SPEND_LOG` |
| Operator scripts | `OPERATOR_SEPOLIA_PRIVATE_KEY` for ENS, `OPERATOR_HEDERA_PRIVATE_KEY` for ERC-8004 and HCS, `OPERATOR_API_TOKEN`, `HCS_TOPIC_ID`, `API_BASE_URL` |
| API Worker variables | `FACILITATOR_URL`, `PAYMENT_ASSET`, `PAYMENT_NETWORK`, `HEDERA_MIRROR_NODE_URL`, `HCS_TOPIC_ID`, `ALLOWED_ORIGINS`, `PRIVY_APP_ID`, `PRIVY_VERIFICATION_KEY` (public key) |
| API Worker secret | `OPERATOR_API_TOKEN` |
| Seller MCP | `API_BASE_URL`, `ALLOWED_ORIGINS` |
| Web, embedded at build time | `VITE_API_BASE_URL`, `VITE_SEPOLIA_RPC_URL`, `VITE_HEDERA_MIRROR_NODE_URL`, `VITE_PRIVY_APP_ID` ([example](../apps/web/.env.example)) |

The local buyer’s payment key and the operator’s HCS write key stay on their respective machines. The registration Worker has separate keys for issuing names and sponsoring first-time fees. The manual `smoke-live` workflow runs on `main` with a test buyer key in the `live-test` environment. The local alternative is `node scripts/smoke-live.ts`.

## Why record versions on HCS?

Each revision needs one low-cost message. Consensus assigns an order and timestamp (`consensus_timestamp`), and anyone can compare a body hash with the record through a Mirror Node. A topic submit key can restrict writes to the operator’s version-recording key, which stays off the Worker.

## Test coverage and limits

- The ENSIP-31 payment preference and the ENSIP-11 address encode Hedera Testnet as EVM chain 296 (coinType `0x80000128`). Interoperability with other ENSIP-31 apps that display Hedera is unverified.
- Contract calls target the ABI deployed on Sepolia. See research note R-17 above. CPU usage on the Workers Free plan has not been benchmarked; the recorded runs did not hit its limit (R-09).
- The browser purchase path was tested once on the public deployment on 2026-12-05. A Privy email-login embedded wallet associated USDC, signed the hash with `secp256k1_sign`, paid through x402, and displayed version 1 of `article-2-approve-beforereleasetime` with an HCS-verified citation. Other wallets and failure cases such as insufficient funds or declining account activation remain untested in that run.
- An article posted from the page goes on sale when its author records it on HCS from their own wallet. After a save succeeds, the page sends the version record (article id, version, SHA-256 of the body) to the HCS topic with the author's payee account as the payer, and the API reads it back from the Mirror Node and compares it. The account pays the fee in test HBAR. The topic has no submit key, so anyone can write to it; the API therefore accepts only a record that the author's own account sent (a record from any other account is refused as `not_author`). A version whose recording failed stays "awaiting publication" and can be retried with the **Start selling** button in the list. The operator CLI (`node scripts/publish-version.ts --article <ARTICLE_ID> --version <VERSION>`, `--execute` to record) remains as a fallback. An article already withdrawn from sale stays withdrawn when revised and recorded.

## Issuing author names from the web app

Sign in by email on the author page and choose a name under `fetchdog.eth`. FetchDog reserves it for 30 minutes before signing. If the receiving wallet needs HBAR, FetchDog funds initial fees after verifying the wallet’s signature. The author signs the seller ID creation and registration details. The login ID stays offchain. A progress indicator shows issuance status. If interrupted during the Hedera steps, resume in the same browser with the same account and name. Once the API accepts the request the Worker continues issuance even after the tab closes. After ENS registration, check USDC association separately on the author page.

**Operator setup.** Apply `0002_author_registration.sql` to the API’s D1 database. Configure the Worker with `SEPOLIA_RPC_URL` and dedicated test issuance key `REGISTRAR_SEPOLIA_KEY`. Fund the issuance wallet with Sepolia ETH. The parent administrator grants it registration rights once on the existing UserRegistry using `grantRootRoles(1, issuerAddress)`; the API checks `hasRootRoles(1, address)` and the wallet balance before issuance. Keep the parent owner key and HCS key local. Dedicate the issuer to this API and limit its funding. It creates a resolver for the new name and delegates endpoint and price updates to the author. Deploy the web app, API, and once-per-minute Cron Trigger to enable issuance. Before the issuance key is configured, new registrations receive HTTP 503; existing authors retain access. [Verified registry implementation](https://eth-sepolia.blockscout.com/address/0x9bd8a88719068d09ecee662f36c0e3856708366a?tab=contract)

**Initial fee sponsorship.** Apply `0003_author_fee_grants.sql`, configure the dedicated Hedera Testnet ECDSA key as `HEDERA_FEE_SPONSOR_KEY`, and fund its wallet with test HBAR. The sponsor tops up the shortfall to 5 HBAR once per login and once per wallet, with at most ten grants per rolling 24 hours. Each transfer has a separate network fee cap of 2 test HBAR. The testnet sponsor address is `0xa321d9eB80Be127731Cea4E8A4ef47eBe8adca79`. The ENS, HCS, and payment wallets are managed separately.

Privy-authenticated clients use `GET /api/me/registration` for status and availability and `POST /api/me/registration` to apply or advance registration. Codex assisted with the registration API, UI, simulated-network tests, and diagrams. [Registration spec (Japanese)](../specs/003-author-registration/spec.md) · [API contract](../packages/openapi/backend.yaml)

## Original work and reuse

Work on this repository began during the hackathon on 2026-12-04. The commit history records its development.

| Category | Work |
| --- | --- |
| Built during the hackathon | API, seller and buyer MCPs, web app, shared and OpenAPI packages, scripts, tests, specs, project instructions, demo inputs, and run logs |
| Libraries | Hono, Cloudflare Agents SDK, MCP TypeScript SDK, x402 core/Hedera/fetch packages, Hiero SDK, viem, Privy, Zod, React, Vite, Lism CSS, Biome, Knip, jscpd, Vitest, and Newman |
| References | Earlier spikes informed procedures, values, and pitfalls. The devcon8-workshop at commit `8279b7f` informed MCP serving, Durable Object setup, Hono initialization, and Biome settings. No spike or workshop code was copied. |
| Pre-existing material | ERC-8004 agent ID 234 came from an earlier experiment; its name and endpoint were updated for submission. The demo articles draw on experiments actually reproduced on Sepolia and include the transaction hashes. |

## AI use

- **Claude Code** helped write the Spec Kit artifacts, applications, shared packages, operator scripts, unit and integration tests, Postman collection, and project instructions. Research and task notes record decisions and findings. Live run results are in the test log.
- **At runtime**, Claude Code compares a reader’s goal with public evidence for excerpt articles. For older articles it extracts facts from code and error output, then fixed rules decide the match. The extraction check reproduced the demo facts in five runs. [Buyer prompt](demo/buyer-prompt-en.md) · [Extraction check](../scripts/check-extraction.ts)
- **The team** chose the product, prize targets, protocols, scope, dependencies, and demo inputs. People managed keys and approved deployments, name acquisition, and transfers.
- **Codex** helped create the initial README, original FetchDog flow HTML and animation, and diagrams using the project logo and specifications. It also helped design, implement, and regression-test excerpt purchasing and evaluate decisions on an actual manuscript.

## Claude Code reader wallets

Claude Code starts OAuth at `/reader/mcp`. The Worker checks PKCE and the loopback callback. The reader signs in with Privy and approves a budget in the browser. The Worker uses the verified identity to retrieve a dedicated wallet, creating it on the first visit. FetchDog controls the signer and checks expiry and revocation at each signature. D1 reserves each purchase against the budget. Token association requires separate consent. Browser and MCP purchases belong to their respective wallets.


FetchDog is a product that puts real added value back into what engineers publish, and brings back the fun and the value that technical writing used to have.
>
> Generative AI has greatly increased the number of tech blog posts on Qiita, DEV and elsewhere. More posts is not a bad thing in itself. But the same content at the same level of quality is being mass-produced, and many people are fed up with it. The effect goes beyond blogs. People are starting to ask what the point of tech conferences and engineer communities is. If AI can do everything, why bother with a conference or a blog?
>
Some authors now say outright that they wrote a post by hand.

I think the root of the problem is that the barrier to publishing has dropped sharply. And once a post is published, AI agents search it and read it in bulk for free, and it feeds into other people's output. Technical knowledge is being sold off for nothing. That is why people are fed up.

I built FetchDog as my answer to that.

Here is how it works. The author writes a normal Markdown post, sets a price, and picks one or two lines to show for free. The reader's AI (Claude Code) compares those lines with the reader's own error and code. Then it does one of four things: answer from the free lines, ask one question, buy, or skip. If it buys, it pays the author 0.01 test USDC over x402 on Hedera Testnet, gets the full text, and quotes the line that answers the question. That line is checked against the exact version that was sold.

In the demo, one author publishes one post about moving a vinext app to Cloudflare Workers. A reader's AI is asked how the author set it up. The free lines match the question but do not include the steps, so it buys once and quotes the answer. In a fresh session, the AI is asked something the free lines already answer, so it answers and spends nothing. If a question does not fit the post, for example a build error when the post only covers runtime failures, the AI skips it and signs nothing. On a real manuscript, four different questions gave four different outcomes in each of five runs.

ENS is how the buyer finds the author. Each author has a subname like alice.fetchdog.eth on Sepolia. From that name alone, the buyer reads the seller's endpoint, the payee address, the asset the author wants, and the author's ERC-8004 agent identity, which points back to the name. Just before signing, it checks that the payee in ENS, the payee in the agent registry and the payee in the 402 response are the same account. If one is different, it stops without signing. Nothing is hardcoded. Every value is read from ENS at the time of use.

The reader's code and error text stay in their own Claude Code session. Only search terms and the few facts needed to check a match are sent out. A buyer who lost the connection after paying can get the same version again for free by signing a one-time challenge.
