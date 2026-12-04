# 時間待ちの前に `approveTimeLockExecution` を呼ぶと `BeforeReleaseTime` で止まる

## 無料プレビュー

- 対象 SDK：`@bloxchain/sdk` 2.0.2（`@bloxchain/contracts` 2.0.0、チェーン上のエンジン 1.1.0）、viem 2.58.8
- 環境：Ethereum Sepolia。Bloxchain の BasicAccount（時間待ち1日。最短は1日）
- 対象の操作：保留中の依頼（実行先は ENSv2 の `setText`）に対する、持ち主の `approveTimeLockExecution(txId)`
- 失敗の条件：依頼を出してから、時間待ちの期間が過ぎる前に承認した（持ち主の `setText` に TD_APPROVE が付いている状態）
- 証拠の種類：実行前の試算で出た失敗理由（`0xee142cd7`）と、実際に revert した Sepolia の取引
- **対象外**：
  - 権限不足（`NoPermission`）で止まるケース。特に取り消しの権限の問題
  - ビルド・コンパイル・型検査の段階で失敗するケース
  - 別の SDK の版、別のチェーン
- 記事の版：1
- 価格：0.01 テスト USDC

## 有料本文

### 起きたこと

エージェントの保留依頼（txId 19）を、期間が明ける前に持ち主が承認して revert した。取引は `0xd489916822e532f45e9a0fc1bba9654ba22afe295283d99f63d7fcc38b8c38df`（アカウント `0xc5Ecf804fd8f9fcacE238Bd3B080fC2e81B65014`）。送る前の試算の理由は `BeforeReleaseTime（時間待ちの前）`。

### 理由を取り違えないために

**revert した取引を見ても、理由は分からない。** Etherscan は、時間待ちの前の承認の revert を `Fail` とだけ表示する（`0xd4899168…`、ブロック 12270356。別アカウントの同じ操作 `0x45fc563bd5e8b24c9a54e7699fc1ee988c6655425cd8f38008669259f085e7ff`、ブロック 12261745 でも同じ）。理由は、**送る前に `simulateContract` でエラーのセレクタを読む**ことで分かる。

- `0xee142cd7` → `BeforeReleaseTime`（時間待ちが明けていない）
- `0xf37a3442` → `NoPermission`（権限がない）

同じ「早すぎる承認」の実験でも、権限の状態で理由が変わった。

| 実験 | 持ち主の `setText` の権限 | 試算の理由 | 取引 |
|---|---|---|---|
| 1回目（txId 13） | SIGN_REQ_APPROVE だけ | `NoPermission` | `0xccee5de8ce5c9ebdffdcacb4af2050fd06d3ac182424b96adaeaf0ce97ec9545` |
| 2回目（txId 19）、権限の付け直し後 | TD_APPROVE・TD_CANCEL・SIGN_REQ_APPROVE | `BeforeReleaseTime` | `0xd489916822e532f45e9a0fc1bba9654ba22afe295283d99f63d7fcc38b8c38df` |

1回目のとき、Etherscan にはエラー名まで出ていた（`0xccee5de8…`、ブロック 12270339。別アカウントの同じ状況 `0x5d1a5de8e5dace23ecd793d9f2387d334b1df7ae10bec1d1ab5267931898c80b`、ブロック 12261695 でも同じ）。`Fail with error 'NoPermission (caller=0xcA341C…)'`。つまり、同じ「早すぎる承認」でも、権限不足は理由が表示され、時間待ちの前は `Fail` だけになる。つまり、権限が足りない状態の revert は `NoPermission` だったのに、時間待ちの失敗と取り違えかけた。

### 直し方

- 時間待ちの期間が過ぎてから承認する。最短は1日なので、デモでは「保留」「早すぎる承認の拒否」「取り消し」を見せ、承認の成功は別に用意する
- 権限が原因ではないことは、権限を `getActiveRolePermissions` で読み戻して確かめる（記事1の手順）

### 2回目の流れ（Sepolia、アカウント `0xc5Ecf804fd8f9fcacE238Bd3B080fC2e81B65014`）

| 手順 | 結果 | 取引 |
|---|---|---|
| 持ち主が署名して `payment-preference` を即時に書き換え | 成功 | `0xcfe2ca0a58adc8ebde4412d2df1baba12d203d33d713dfc875cbfa1853b38b0d` |
| agentA が変更を依頼（時間待ち）、txId 19 | 保留。値は変わらない | `0x071cb3fe3b9c6bc871c8003484f6a77a43089eda1372cbe4966255740e06bf3a` |
| agentA が許可リストにない resolver を呼ぶ | revert（拒否） | `0x82acc129ab4db7e1313bf6ce00a572e2d68ed4fd1e8defe8b406e9f716d242b2` |
| 持ち主が時間待ちの前に承認 | 試算の理由 `BeforeReleaseTime`、revert | `0xd489916822e532f45e9a0fc1bba9654ba22afe295283d99f63d7fcc38b8c38df` |
| 持ち主が依頼を取り消す | 成功。値は変わらない | `0x2e99219ad92d3a0872656d376da54c386845e3e5e34ae13d97ddf5bfc6f5d8b6` |

### 引用できる一行

> revert した理由は、送る前の試算でセレクタを読むまで分からない。`0xee142cd7` は BeforeReleaseTime、`0xf37a3442` は NoPermission。

### 確かめたこと・確かめていないこと

- 確かめた：権限がそろった状態で、早すぎる承認が `BeforeReleaseTime` で止まる。権限が足りない状態では同じ操作が `NoPermission` で止まる（Sepolia、上の版）
- 確かめていない：期間が明けた後の承認の成功、他の版
