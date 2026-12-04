# デモ用の二記事（T051a）

デモの「買う」「見送る」で使う、同じ SDK・同じ版の記事2本。**下書きは、59 の事前検証の記録から起こしたもの。`【要確認】` の箇所は、実機で確かめてから埋める。確かめていない値を本文に入れない。**

出どころ：`/Users/harukikondo/Documents/Obsidian_Vault/02_idea/20261127_ethglobal_agentic_markets/59_BloxchainとENSv2の事前検証計画.md`（S4・S4b・S4 の2回目）と、同フォルダ `59_blox_ens_spike/src/04b_fix_cancel.ts`。

| ファイル | 役割 | 題材 |
|---|---|---|
| `article-1-cancel-nopermission.md` | 買う記事 | 所有者が `cancelTimeLockExecution(txId)` を呼ぶと `NoPermission` になる |
| `article-2-approve-beforereleasetime.md` | 同じ SDK だが外れる候補 | 時間待ちの前に `approveTimeLockExecution` を呼ぶと `BeforeReleaseTime` になる |

## 公開時に決める分け方

- 「無料プレビュー」の節 → 公開の検証条件（SDK・版・環境・操作・証拠の種類・対象外・記事の版・価格）
- 「有料本文」の節 → 有料。実際の引数、変更前後の設定、観測した成功と失敗、引用できる一行

## T051a の完了までにやること

- [ ] 記事1の「変更前」を、実機でもう一度再現する（Sepolia の持ち主は 04b で権限を付け直し済みなので、現状では `NoPermission` にならない。新しいアカウントで S2 までをやり直すか、権限を外して再現する）
- [ ] 記事1・2の `【要確認】` を、取引のハッシュ全文・試算の出力で埋める（Etherscan で Bloxchain アカウントを引く）
- [ ] 記事1の「対象外」に、ビルド・型検査の失敗を入れてあることを確認する
- [ ] **デモ2回目用のビルドエラーを実際に再現して保存する**（`docs/demo/articles/build-error/` に、コードとコンパイラ出力をそのまま。作り話の出力は使わない）。案：`cancelTimeLockExecution` の引数に `bigint` ではなく `number` を渡す。型検査で落ちるかは、実機の `tsc` で確かめてから採用する【要確認】
- [ ] 質問文は実装計画で固定：「所有者で `cancelTimeLockExecution(txId)` を呼ぶと `NoPermission` になります。添付のコードと実行結果から、次に何を確認すればよいですか？　調査予算は0.01テストUSDCです」
- [ ] 入力A（`setText` の権限エントリを添付）と入力B（Aから権限エントリだけを外す）を、実際の `getActiveRolePermissions` の出力から作る
