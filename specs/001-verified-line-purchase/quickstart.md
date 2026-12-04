# Quickstart: 検証の手順（提出 MVP）

この feature が動くことを確かめる手順。コマンドは実装後に README と揃えて更新する（今は予定）。
契約は [contracts/](./contracts/)、データは [data-model.md](./data-model.md) を見る。

## 前提

- Node 26.13.1（`.nvmrc`）、pnpm 10
- `.env`（コミットしない）にテスト専用の鍵：買い手の Hedera ECDSA 鍵、著者 CLI の HCS 書き込み鍵、Sepolia の RPC。変数名は `.env.example`
- デプロイ先の秘密は Wrangler secret と Vercel の環境変数
- 払う側・受け取る側の口座がテスト USDC に関連付け済みで、払う側に 0.02 以上の残高
- 販売エージェントの ENS 名に、contracts/ens-records.md の記録が揃っている

## G. 品質ゲート（「完了」の条件、constitution III）

```bash
pnpm install --frozen-lockfile
pnpm check   # 型の再生成で差分ゼロ → 型検査 → biome ci → knip → jscpd → vitest → vite build → wrangler dry-run ×2 → newman
```

期待：9 項目すべて成功。1 つでも失敗なら「完了」にしない。

## S1. 完成の判定・一回目：買う（US1）

1. 記事 2 件（`cancelTimeLockExecution` の実行時エラーを扱う記事と、もう 1 件）が `sellable`
2. Claude Code に、`NoPermission` の実行時エラー・関連コード・予算 0.01 テスト USDC を渡す
3. 期待：
   - 署名の前に、購入理由・未確認事項・価格が表示される
   - `resolve_seller` の `identity` の 3 項目がすべて true
   - 着金 1 回（HashScan で確認）、本文 200
   - 引用した一行・記事の版・HCS の版ハッシュ・取引のリンクが一画面に並び、引用行が本文に実在する

## S2. 完成の判定・二回目：見送る（US2）

1. S1 と同じ記事・版・価格・予算で、相談だけを同じ呼び出しを含むコードのビルドエラー（コンパイラ出力）に変える
2. 期待：`outcome = skip`、理由に対象外の項目、**署名要求 0 回・支出 0**（買い手の支出履歴に増分なし）

## S3. 聞き返しと無料回答（US2）

- 入力 A（権限エントリを添付）：`answer_free` で支出 0、または購入理由付きの `buy`
- 入力 B（A から権限エントリだけを外す）：`ask_one`、質問は 1 つ、支出 0
- 同じ LocalFacts と検証条件で判断を 5 回実行し、結果と理由の項目が 5 回とも同じ（SC-002。`tests/unit/buyer/decision.test.ts`）

## S3b. 事実の抜き出しの再現性（SC-009、実演の前に 1 回）

1. 実演の相談 4 件（実行時エラー・ビルドエラー・入力 A・入力 B）を、それぞれ 5 回 Claude Code で事実の抜き出しから通す（`scripts/check-extraction.ts`）
2. 期待：正規化した LocalFacts が 5 回とも一致する。一致しない相談は実演に使わず、入力を直して再実行する
3. 結果は `docs/demo/test-log.md` に残す。LLM を呼ぶため `pnpm check` には入れない

## S4. 投稿と版（US3）

1. 著者でログインし、検証条件の必須項目を 1 つ欠いて投稿 → 422 と欠けた項目
2. 正しく投稿 → `stored`。`scripts/publish-version.ts` で HCS に記録 → `confirmHcsRecord` → `sellable`
3. 編集して版 2 を公開 → 版 1 が残る

## S5. 読み直し（US4）

- 本人の署名 → 200（支払いなし）、版 2 公開後も版 1
- 別の鍵 403、期限切れ 401、記録なし 404、未購入 402、nonce の再利用 409

## S6. 公開デモ（US5、ENS の賞）

1. クリーンなブラウザで公開 URL を開き、ログインせずに販売エージェントの ENS 名を入力
2. 期待：窓口・受け取り先・資産・身元の両方向・財布の一致が表示される（3 分以内、SC-006）
3. 販売エージェントに対象外を質問 → 根拠の項目付きの回答
4. 著者が EAC で窓口の記録を変える → 次の解決で反映。別の著者の記録や受け取り先の変更は拒否

## S7. 失敗の扱い（Edge Cases）

- 旧受け取り先を 402 に入れたテスト → 署名 0 回で停止
- 同時に 2 回購入 → 送金 1 回、1 件は 409
- 精算直後に切断 → 送金 1 回、読み直しで回復
- ファシリテーターを止めた状態 → 503。読み直しと無料検索は動く

## 記録に残すもの

コミットの SHA・デプロイ URL・記事版・取引 ID・HCS 参照を同じ試験記録（`docs/demo/`）に残す。
