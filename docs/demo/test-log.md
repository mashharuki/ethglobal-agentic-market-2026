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
