# 所有者なのに、`cancelTimeLockExecution` が `NoPermission` で止まる

## 無料プレビュー

- 対象 SDK：`@bloxchain/sdk` 2.0.2（`@bloxchain/contracts` 2.0.0、チェーン上のエンジン 1.1.0）
- 環境：Ethereum Sepolia。Bloxchain の BasicAccount（持ち主・Broadcaster・Recovery を分けた構成、時間待ち1日）
- 対象の操作：持ち主（OWNER_ROLE）による `GuardController.cancelTimeLockExecution(txId)`。保留中の依頼の実行先は ENSv2 の PermissionedResolver の `setText(bytes,string,string)`
- 失敗の条件：持ち主の `setText` の権限が「署名して即時実行」（SIGN_META_REQUEST_AND_APPROVE）だけで、時間待ちの承認・取り消し（TD_APPROVE・TD_CANCEL）が付いていない
- 証拠の種類：実行前の試算（`simulateContract`）の失敗理由と、直した後に成功した Sepolia の取引
- **対象外**：
  - ビルド・コンパイル・型検査の段階で失敗するケース（この記事は実行時の失敗だけを確かめている）
  - 別の SDK の版、別のチェーン
  - `setText` の権限に TD_CANCEL が付いているのに `NoPermission` になるケース（未検証）
  - 保留の依頼者がエージェントで、持ち主ではないケース
- 記事の版：1
- 価格：0.01 テスト USDC

## 有料本文

### 起きたこと

持ち主として、エージェントが出した `setText` の保留依頼（txId 19）を取り消そうとして `NoPermission` になった。承認・取り消しの受け口（`approveTimeLockExecution`・`cancelTimeLockExecution`）の権限は、持ち主が最初から持っていた。それでも止まった。

### 原因

取り消しの受け口だけでなく、**実行先の関数（`setText`）にも TD_CANCEL の権限が要る。** 持ち主の `setText` の権限は、前の手順で「署名して即時実行」だけが付いていた。時間待ちの取り消しの動作は付いていなかった。

直前の手順で「持ち主に `setText` の承認・取り消しを足す」設定を送ったとき、結果は「すでに設定済み」と出ていた。実際は、同じ関数を足したことで `ResourceAlreadyExists` で巻き戻っていた。私の送信処理が「すでにある」を成功として扱っていたので、気づくのが遅れた。

### 直し方（実際の引数）

権限の追加は上書きではない。同じ関数を足すと `ResourceAlreadyExists` で巻き戻る。**1つの設定の中で「外す → 必要な動作をまとめて付け直す」。**

- 呼ぶもの：`roleConfigBatchRequestAndApprove`
  1. `REMOVE_FUNCTION_FROM_ROLE`：OWNER_ROLE から `setText` を外す
  2. `ADD_FUNCTION_TO_ROLE`：OWNER_ROLE に `setText` を、元の動作に SIGN_META_REQUEST_AND_APPROVE・TD_APPROVE・TD_CANCEL を足して付ける
- 設定後は `getActiveRolePermissions(OWNER_ROLE, owner)` で読み戻し、`setText` の `grantedActionsBitmap` に TD_APPROVE・TD_CANCEL・SIGN_REQ_APPROVE がそろったことを確かめる

### 変更前後の権限（OWNER_ROLE の `setText`）

| | 付いている動作 |
|---|---|
| 変更前 | SIGN_REQ_APPROVE だけ（署名して即時実行） |
| 変更後 | TD_APPROVE・TD_CANCEL・SIGN_REQ_APPROVE |

### 観測した失敗と成功

- 変更前の試算：`cancelTimeLockExecution(txId)` → `NoPermission`（セレクタ `0xf37a3442`）【要確認：試算の出力をそのまま貼る】
- 権限の付け直し：Sepolia の取引 `0x29cd83…4b1b`【要確認：全文】
- 変更後の取り消し：成功。txId 19 は CANCELLED。取引 `0xac964b…468a`【要確認：全文】

### 引用できる一行

> 権限の追加は上書きではない。同じ関数を足すと ResourceAlreadyExists で巻き戻る。外す→付け直すを1つの設定で行い、設定後に読み戻して確かめる。

### 確かめたこと・確かめていないこと

- 確かめた：上の手順で、持ち主の取り消しが成功した（Sepolia、上の版）
- 確かめていない：他の版、他の実行先の関数、保留の依頼者がエージェントのケース【要確認】
