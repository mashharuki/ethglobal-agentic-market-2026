# Contract: 販売エージェントの ENS 記録と ERC-8004 の結び付け

値（名前・アドレス・agentId）はここに書かない。正本 66 の参照索引と実装計画、提出用に取得した名前は README を見る。

名前の形（FR-026）：運営が持つ親の名前 `<親の名前>.eth` の下に、著者ごとのサブネーム `<著者>.<親の名前>.eth` を作る。下の記録はこのサブネームの専用リゾルバーに置く。著者を足すときは、サブネームと記録を作る。

| 記録 | キー・種類 | 値の形 | 誰が書けるか |
|---|---|---|---|
| 販売の窓口 | text `agent-endpoint[mcp]` | 公開した販売 MCP の `/mcp` の URL | 著者（EAC で委任） |
| 価格の既定値 | text（キー名は実装時に決め README に書く） | 最小単位の整数 | 著者（EAC で委任） |
| 受け取り先 | addr、coinType `0x80000000n \| 296n`（BigInt で計算） | 受け取り口座の EVM アドレス | 運営のみ（著者に委ねない） |
| 受け取る資産 | data `payment-preference`（ENSIP-31、ERC-7930） | Hedera Testnet（EVM chain 296）の USDC | 運営のみ |
| 身元の結び付け | text `agent-registration[<ERC-7930 の登録簿>][<agentId>]` | `1` | 運営のみ |

読み方：Sepolia の ENSv2 は古い版のため、`text()` を直接呼ばず `resolve(name, data)` か UniversalResolverV2 で読む。

## 署名の前に確かめること（FR-016）

1. ENS → 登録簿：上の `agent-registration` が `1`
2. 登録簿 → ENS：ERC-8004 の登録ファイルに同じ ENS 名と MCP の窓口
3. 財布の一致：ERC-8004 の agentWallet ＝ ENS の受け取り先 ＝ 402 の `payTo`（Mirror Node で Hedera の口座 ID に正規化して比べる）
4. 資産とネットワーク：402 の値 ＝ `payment-preference`
5. 関連付け：払う側と受け取る側の両方が USDC に関連付け済み（Mirror Node）

どれかが false なら署名 0 回で止め、どの項目かを返す。
