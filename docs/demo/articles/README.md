# デモ用の二記事（T051a）

デモの「買う」「見送る」で使う、同じ SDK・同じ版の記事2本。**2026-12-05 に、59 のスクリプトを実機（Sepolia）で再実行したログから本文を更新済み。確かめていない値を本文に入れない。**

出どころ：`/Users/harukikondo/Documents/Obsidian_Vault/02_idea/20261127_ethglobal_agentic_markets/59_BloxchainとENSv2の事前検証計画.md`（S4・S4b・S4 の2回目）と、同フォルダ `59_blox_ens_spike/src/04b_fix_cancel.ts`。

| ファイル | 役割 | 題材 |
|---|---|---|
| `article-1-cancel-nopermission.md` | 買う記事 | 所有者が `cancelTimeLockExecution(txId)` を呼ぶと `NoPermission` になる |
| `article-2-approve-beforereleasetime.md` | 同じ SDK だが外れる候補 | 時間待ちの前に `approveTimeLockExecution` を呼ぶと `BeforeReleaseTime` になる |

## 公開時に決める分け方

- 「無料プレビュー」の節 → 公開の検証条件（SDK・版・環境・操作・証拠の種類・対象外・記事の版・価格）
- 「有料本文」の節 → 有料。実際の引数、変更前後の設定、観測した成功と失敗、引用できる一行

## T051a の完了までにやること

- [x] 記事1の「変更前」を実機で再現した（新しいアカウント `0xc5Ecf804…5014`、`NoPermission` を試算で確認）
- [x] 取引ハッシュ全文と、試算の出力を記事に入れた（2026-12-05 に提供されたログと Etherscan の画面から）
- [x] 記事1の「対象外」に、ビルド・型検査の失敗を入れてある
- [x] デモ2回目用のビルドエラーを再現した（`build-error/`。コードは手順のスニペットから再構成。上の注意を参照）
- [x] 入力A・B を実際の権限の出力から作った（`inputs/`）
- [x] 新アカウントの取引 3件の Etherscan 上の表示を確かめた（`0xccee5de8…`＝`Fail with error 'NoPermission'`、`0xd4899168…`＝`Fail` のみ、`0xc3e21e70…`＝`Success`＋「一部の動作が実行されていない可能性」。記事に反映済み）
- [ ] `0xc3e21e70…` の中の動作が `ResourceAlreadyExists` かを確かめる（Etherscan の内部トレースは `Error` とだけ表示され、名前が出ない。`cast call --block` での再実行が必要）
- [ ] 記事の本文を、提出用の ENS サブネームと公開 MCP で動くデモの実データに合わせて見直す（T026 側）

質問文は実装計画で固定：「所有者で `cancelTimeLockExecution(txId)` を呼ぶと `NoPermission` になります。添付のコードと実行結果から、次に何を確認すればよいですか？　調査予算は0.01テストUSDCです」
