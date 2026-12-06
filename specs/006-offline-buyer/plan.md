# 実装計画

1. D1に委任先ウォレットを保存。承認メッセージにウォレットIDを含め、Privyのウォレットのアドレスと本人の署名を照合する。
2. Privyでセッションごとにsecp256k1_signだけを許可する期限付きポリシーを作り、著者用鍵とは独立した買い手用signerを登録する。接続コマンドは設定後に渡す。
3. 買い手WorkerがD1の購入予約を一度だけ取得し、取引を組み立てて署名する。署名前にセッションと予算を確認。結果不明の支払いは再送しない。
4. ローカルDBと模擬署名で予算・期限・停止・並行購入を確認する。実テストネットの初回購入は運営設定後、専用ウォレットで検証する。

## 有効化と実機確認

1. Privy の同一アプリに買い手専用の authorization key と signer を用意する。TEE ウォレットでユーザーが署名者を追加できる設定が必要。署名時刻は Privy が制限し、Hedera の送金先・通貨・累計額は生のハッシュを組み立てる Worker が制限する。
2. 買い手 Worker に `PRIVY_APP_ID`、`PRIVY_SIGNER_ID` と Worker Secrets の `PRIVY_APP_SECRET`、`PRIVY_AUTHORIZATION_KEY` を設定する。秘密値は Web に渡さない。
3. 共有 D1 に `0005_offline_buyer.sql` を適用し、買い手 Worker をデプロイする。Vercel の `VITE_BUYER_SIGNER_ID` に同じ公開 signer ID を指定して Web をビルドする。
4. テスト用の買い手でバックグラウンド購入を承認し、コマンドをコピーしてタブを閉じる。Claude で `wallet_status` の signingMode が background であることを確認。0.01 テスト USDC の記事を購入し、本文・取引 ID と Mirror Node の着金を突き合わせる。条件の合わない入力、停止後、期限切れでも支出ゼロを確認する。
5. 同一購入の結果が unconfirmed の場合は取引履歴を照合する。新しい予算で再購入する前に着金の有無を確認する。

Privy の SDK 型で `secp256k1_sign` を指定できる。運用アプリでこのメソッドを期限付きで許可できるかは手順4で確認する。承認に失敗した場合は接続コマンドを発行しない。買い手と別の署名者が同じウォレットに既に設定されている場合、既存の許可を維持するためバックグラウンド署名の更新は停止する。[期限ポリシーの仕様](https://docs.privy.io/controls/policies/example-policies/timebound)

### 公開環境で署名用IDが取得できない場合

2026-12-06、Privy が FetchDog の Web に配信する公開設定で `embedded_wallet_config.mode = legacy-embedded-wallets-only` を確認した。この間はブラウザー署名を使用する。運営者は Privy Dashboard の **Wallets → Advanced → Request access to migrate to TEE** から手続きを確認する。切り替えはアプリ全体に及び、既存ウォレットの移行は一方向。TEE 有効化後は同じアカウントで再ログインし、ウォレットIDを取得して購入権限を承認する。[Privyの移行手順](https://docs.privy.io/recipes/tee-wallet-migration-guide)
