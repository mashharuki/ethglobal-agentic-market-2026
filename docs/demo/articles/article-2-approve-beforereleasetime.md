# 時間待ちの前に `approveTimeLockExecution` を呼ぶと `BeforeReleaseTime` で止まる

## 無料プレビュー

- 対象 SDK：`@bloxchain/sdk` 2.0.2（`@bloxchain/contracts` 2.0.0、チェーン上のエンジン 1.1.0）
- 環境：Ethereum Sepolia。Bloxchain の BasicAccount（時間待ち1日。最短は1日）
- 対象の操作：保留中の依頼（実行先は ENSv2 の `setText`）に対する、持ち主の `approveTimeLockExecution(txId)`
- 失敗の条件：依頼を出してから、時間待ちの期間が過ぎる前に承認した
- 証拠の種類：実行前の試算で出た失敗理由（`0xee142cd7`）と、実際に revert した Sepolia の取引
- **対象外**：
  - 権限不足（`NoPermission`）で止まるケース。特に取り消しの権限の問題
  - ビルド・コンパイル・型検査の段階で失敗するケース
  - 別の SDK の版、別のチェーン
- 記事の版：1
- 価格：0.01 テスト USDC

## 有料本文

### 起きたこと

エージェントの保留依頼（txId 25）を、期間が明ける前に持ち主が承認して revert した。取引は `0x45fc56…7ff`【要確認：全文】。

### 理由を取り違えないために

最初の実験（txId 19）でも承認は revert したが、そのときの理由は `BeforeReleaseTime` ではなく `NoPermission` だった可能性が高い。権限が足りない状態で送ったためで、revert しただけでは理由が分からない。**送る前に `simulateContract` で理由のセレクタを読む。**

- `0xee142cd7` → `BeforeReleaseTime`（時間待ちが明けていない）
- `0xf37a3442` → `NoPermission`（権限がない）

権限がそろった状態（OWNER_ROLE の `setText` に TD_APPROVE が付いている）で、2回目の試算が `BeforeReleaseTime` を返した【要確認：試算の出力をそのまま貼る】。

### 直し方

- 時間待ちの期間が過ぎてから承認する。最短は1日なので、デモでは「保留」「早すぎる承認の拒否」「取り消し」を見せ、承認の成功は別に用意する
- 権限が原因ではないことは、権限を読み戻して確かめる（記事1の手順）

### 引用できる一行

> revert した理由は、送る前の試算でセレクタを読むまで分からない。`0xee142cd7` は BeforeReleaseTime、`0xf37a3442` は NoPermission。

### 確かめたこと・確かめていないこと

- 確かめた：権限がそろった状態で、早すぎる承認が `BeforeReleaseTime` で止まる（Sepolia、上の版）
- 確かめていない：期間が明けた後の承認の成功、他の版【要確認】
