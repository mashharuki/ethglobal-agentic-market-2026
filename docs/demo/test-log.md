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
