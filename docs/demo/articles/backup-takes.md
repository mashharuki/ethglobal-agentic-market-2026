# 録り直し用の予備記事

本番のvinext記事と同じく、1テイクにつき1記事・1購入。最初の予備には **Athena** が使いやすい。取引の後にしか見えないスナップショットIDと、読み出した行が一画面に収まる。

| 題名（投稿用） | トピック（投稿用） | 本文 | 照合したZenn原稿（zenn-docs/articles） |
| --- | --- | --- | --- |
| Reading a deleted row with Athena and Iceberg | Athena, Iceberg, SQL | [英語原稿](iceberg-snapshot-en.md) | `aws_athena-iceberg_1.md`「Time Travelで過去のデータを参照する」 |
| How I bootstrapped CDK on Floci | Floci, CDK, SQS, DynamoDB | [英語原稿](floci-bootstrap-en.md) | `aws_floci-cdk.md`「検証の出発点」「CDK bootstrap」 |
| What I saw in a Strands response stream | Strands Agents, TypeScript, streaming | [英語原稿](strands-stream-en.md) | `strands_agent_ts_sdk-1.md`「レスポンスストリーミングも試してみる」 |

各原稿の内容全体を著者画面の本文に貼る。無料抜粋は先頭2行、価格は **0.01テストUSDC**。録画前に「販売中」と、公開検索で著者名・記事の版・抜粋を確認する。支払い後に撮り直す場合は、次の未購入記事に切り替える。新しい会話だけではウォレットの購入履歴は消えない。前回の支払いが未確定なら、先にそのジョブと取引履歴を確認する。

## Claude Codeへの質問

各組の最初の質問は購入用、次は無料用。無料の質問は新しい会話で使う。同名記事がある場合は質問に著者のENS名と版を添える。

### Athena

```text
Find “Reading a deleted row with Athena and Iceberg” on FetchDog. Which snapshot ID did the author query, and which customer did it return? If the excerpt fits but lacks the answer, buy this version once for up to 0.01 test USDC. Quote the result and show the transaction ID.
```

```text
Find “Reading a deleted row with Athena and Iceberg”. Could the author still read the row after deleting it? Quote the free preview only. Spend nothing.
```

収録者の答え合わせ：本文に `8901800667988350258` と `customer 15, Tonya John` がある。

### Floci

```text
Find “How I bootstrapped CDK on Floci” on FetchDog. Which template file and flag did the author use for the local bootstrap? If the excerpt fits but lacks the answer, buy this version once for up to 0.01 test USDC. Quote the command and show the transaction ID.
```

```text
Find “How I bootstrapped CDK on Floci”. Which two AWS resources did the author run locally? Answer from the free preview only. Spend nothing.
```

収録者の答え合わせ：本文のコマンドに `--template "$SCRIPT_DIR/bootstrap-no-ecr.yaml"` がある。

### Strands

```text
Find “What I saw in a Strands response stream” on FetchDog. Which event name appeared beside a piece of the story in the author’s terminal? If the excerpt fits but lacks the answer, buy this version once for up to 0.01 test USDC. Quote the log line and show the transaction ID.
```

```text
Find “What I saw in a Strands response stream”. Did the author see text before the full reply was ready? Answer from the free preview only. Spend nothing.
```

収録者の答え合わせ：本文のログに `modelContentBlockDeltaEvent` がある。
