I tested Iceberg time travel in Athena after deleting a customer row.
The row was still readable in an earlier snapshot. I kept the history query and the SQL that returned it.

## Picking the snapshot

I started with the table history and read it in time order:

```sql
SELECT *
FROM "athena_iceberg_db"."customer_iceberg$history"
ORDER BY made_current_at;
```

My run had three entries: the initial insert, an update, and the delete. I wanted the updated row as it stood just before the delete, so I took the second snapshot ID.

## Reading the row

```sql
SELECT * FROM athena_iceberg_db.customer_iceberg
FOR VERSION AS OF 8901800667988350258
WHERE c_customer_sk = 15;
```

Snapshot 8901800667988350258 returned customer 15, Tonya John. The number belongs to this run. On another table, take the snapshot ID from that table’s own history.
