# 所有者なのに、`cancelTimeLockExecution` が `NoPermission` で止まる

## 無料プレビュー

- 対象 SDK：`@bloxchain/sdk` 2.0.2（`@bloxchain/contracts` 2.0.0、チェーン上のエンジン 1.1.0）、viem 2.58.8
- 環境：Ethereum Sepolia。Bloxchain の BasicAccount（持ち主・Broadcaster・Recovery を分けた構成、時間待ち1日）
- 対象の操作：持ち主（OWNER_ROLE）による `GuardController.cancelTimeLockExecution(txId)`。保留中の依頼の実行先は ENSv2 の PermissionedResolver の `setText(bytes,string,string)`（セレクタ `0xc7279f88`）
- 失敗の条件：持ち主の `setText` の権限が「署名して即時実行」（SIGN_REQ_APPROVE）だけで、時間待ちの承認・取り消し（TD_APPROVE・TD_CANCEL）が付いていない
- 証拠の種類：実行前の試算（`simulateContract`）の失敗理由と、権限を直した後に成功した Sepolia の取引
- **対象外**：
  - ビルド・コンパイル・型検査の段階で失敗するケース（この記事は実行時の失敗だけを確かめている）
  - 別の SDK の版、別のチェーン
  - `setText` の権限に TD_CANCEL が付いているのに `NoPermission` になるケース（未検証）
  - 保留の依頼者がエージェントではなく持ち主のケース
- 記事の版：1
- 価格：0.01 テスト USDC

## 有料本文

### 起きたこと

持ち主として、エージェント（agentA）が出した `setText` の保留依頼（txId 13）を取り消そうとして `NoPermission` になった。

```
The contract function "cancelTimeLockExecution" reverted.

Error: NoPermission(address caller)
                   (0xcA341CE4902756bF9e96e145014DD0aB36A0Fe8E)

Contract Call:
  address:   0xc5Ecf804fd8f9fcacE238Bd3B080fC2e81B65014
  function:  cancelTimeLockExecution(uint256 txId)
  args:                             (13)
  sender:    0xcA341CE4902756bF9e96e145014DD0aB36A0Fe8E
```

エラーのセレクタは `0xf37a3442`。`caller` は持ち主のアドレス。承認・取り消しの受け口（`approveTimeLockExecution`・`cancelTimeLockExecution`）の権限は、持ち主が最初から持っていた。それでも止まった。この失敗は、送信前の試算の段階で出た（取引は出ていない）。

### 原因

取り消しの受け口だけでなく、**実行先の関数（`setText`）にも TD_CANCEL の権限が要る。** 持ち主の `setText` の権限は、アカウントの初期設定で「署名して即時実行」だけが付いていて、時間待ちの取り消しの動作は付いていなかった。

その前の手順で「持ち主に `setText` の承認・取り消しを足す」設定を送ったとき（取引 `0xc3e21e708c4cba816d5cd0619b49ddf0822cd6a237f4babbd406a65c14478b58`）、送信処理は「すでに設定済み」と表示した。この処理は、エラーに `AlreadyExists` を含むと成功扱いにする実装で、実際には権限は足されていなかった。Etherscan でも、この取引（ブロック 12270330）は `Success` と表示され、「一部の動作が実行されていない可能性がある」という注意書きが付いている（送信元は持ち主ではない別のアドレス `0xD1D1…388e`）。外側の取引が成功に見えるため、権限が足りていないことに気づくのが遅れた。

この取引をブロック 12270330 の状態で再実行したトレース（`cast run`）では、内側の `executeRoleConfigBatch` が `custom error 0x430fab94`（`ResourceAlreadyExists`、引数は `setText` のセレクタ `c7279f88`）で revert していた。外側の `roleConfigBatchRequestAndApprove` はこれを巻き戻さず、失敗の内容を含むイベントを出して成功を返し、txId `9` を返した。つまり、**外側の `Success` は、権限が足されたことを意味しない。**

### 直し方（実際の引数）

権限の追加は上書きではない。同じ関数を足すと、権限は変わらないまま「すでにある」扱いになる（上の `0xc3e21e70…` は外側が `Success` で、中は `ResourceAlreadyExists` で止まっている）。**1つの設定の中で「外す → 必要な動作をまとめて付け直す」。**

- 呼ぶもの：`roleConfigBatchRequestAndApprove`
  1. `REMOVE_FUNCTION_FROM_ROLE`：OWNER_ROLE から `setText` を外す
  2. `ADD_FUNCTION_TO_ROLE`：OWNER_ROLE に `setText` を、元の動作に TD_APPROVE・TD_CANCEL を足して付ける
- 設定後は `getActiveRolePermissions(OWNER_ROLE, owner)` で読み戻し、`setText` の動作がそろったことを確かめる

### 変更前後の権限（OWNER_ROLE）

| 関数 | セレクタ | 変更前 | 変更後 |
|---|---|---|---|
| `setText` | `0xc7279f88` | SIGN_REQ_APPROVE | TD_APPROVE, TD_CANCEL, SIGN_REQ_APPROVE |
| `approveTimeLockExecution` | `0x805f14ab` | TD_APPROVE | TD_APPROVE |
| `cancelTimeLockExecution` | `0x97b292fa` | TD_CANCEL | TD_CANCEL |

### 観測した失敗と成功（Sepolia、アカウント `0xc5Ecf804fd8f9fcacE238Bd3B080fC2e81B65014`）

| 手順 | 結果 | 取引 |
|---|---|---|
| agentA が `setText` の変更を依頼（時間待ち）、txId 13 | 保留になる | `0xe3047b0f413010d06fdd48e89fbdb803802650fe5f53e39ed2f2fe467a5ffdbd` |
| 持ち主が取り消しを試算 | `NoPermission`（`0xf37a3442`） | なし（試算で停止） |
| 権限を「外す → 付け直す」（1つの設定） | 成功。`setText` に TD_APPROVE・TD_CANCEL・SIGN_REQ_APPROVE がそろう | `0xf35b45bf41a14251ea2370eedd5e4f5d716b5c77976f1a57ee7adec616ff489d` |
| 持ち主が取り消し | 成功。txId 13 が取り消された | `0xcb32adc4a96775cf22a8487e4d8ed368382749748dc83495dd50823ce1bafba6` |

同じ流れを、別のアカウント（`0xF6c310117Cff4d5E9f66D379548FE01e0CC78b19`、2026-12-03）でも確かめている。権限の付け直し `0x29cd8344ad2bb41d85f661f446ff21cafbc4329436e7dc7da63870fd64dd4b1b`（Success、ブロック 12261719）、その後の取り消し `0xac964bb3dc0215ba5b94d5196650081fb48542a4a60b1a016dc08cfa70f3468a`（Success、ブロック 12261721）。

### 引用できる一行

> 権限の追加は上書きではない。同じ関数を足しても権限は変わらず、取引は成功に見える。外す→付け直すを1つの設定で行い、設定後に読み戻して確かめる。

### 確かめたこと・確かめていないこと

- 確かめた：上の手順で、持ち主の取り消しが `NoPermission` から成功に変わった（Sepolia、上の版。2つのアカウントで確認）
- 確かめた：`0xc3e21e70…` は、外側が `Success` でも、中が `ResourceAlreadyExists`（`0x430fab94`）で止まっている（再実行のトレースで確認）
- 確かめていない：他の版、他の実行先の関数、保留の依頼者が持ち主自身のケース。なお Etherscan の画面では、`0xc3e21e70…` の内部の失敗は `Error` とだけ表示され、エラー名は出ない（名前の確認には再実行が要る）
