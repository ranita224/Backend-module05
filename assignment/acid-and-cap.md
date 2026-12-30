# ACID, transactions, isolation and CAP in this project

## 1. The seat registration transaction

```sql
BEGIN;
INSERT INTO registrations (id, event_id, user_id) VALUES (...);
  -- UNIQUE (event_id, user_id) rejects a duplicate

UPDATE events SET seats_taken = seats_taken + 1
 WHERE id = $1 AND status = 'published' AND seats_taken < capacity AND starts_at > now()
RETURNING capacity, seats_taken;
  -- 0 rows means full or closed: the code throws and everything rolls back
COMMIT;
```

| Letter | In this transaction |
|---|---|
| Atomicity | the registration row and the seat increment happen together or not at all |
| Consistency | keys, `CHECK (seats_taken <= capacity)`, `UNIQUE` and `NOT NULL` hold before and after |
| Isolation | concurrent bookings do not see each other's unfinished work (next section) |
| Durability | once `COMMIT` returns, the booking survives a crash (write-ahead log) |

## 2. What the transaction does not cover

A transaction is not a lock on the outside world. The WebSocket notification is sent **after** `COMMIT`, so subscribers never see a
rolled-back booking. The AI call and any future payment (TeleBirr) must stay outside the transaction, with a compensating action such
as a refund if the booking later fails.

## 3. Isolation level

| Level | Dirty read | Non-repeatable read | Phantom |
|---|---|---|---|
| Read uncommitted | possible | possible | possible (PostgreSQL treats it as read committed) |
| Read committed (PostgreSQL default, used here) | prevented | possible | possible |
| Repeatable read | prevented | prevented | prevented in PostgreSQL |
| Serializable | prevented | prevented | prevented |

**Why READ COMMITTED is enough for the seat counter:** the code never reads a number and then writes it back. It issues one conditional
`UPDATE`. If another transaction changed the same row first, the second `UPDATE` waits for it to commit and then re-checks its `WHERE`
clause against the newest committed version of the row. Two requests therefore cannot both take the last seat. Raising the level to
SERIALIZABLE would add retries without adding safety here. A test sends 12 simultaneous requests for 3 seats and exactly 3 succeed.

**Where a higher level would be right:** a report that reads several tables, for example attendance per event, while organizers cancel
events and students register. At READ COMMITTED each query sees newer data, so two queries in the same report can disagree
(non-repeatable read; new rows appearing are phantoms). `REPEATABLE READ` gives the whole report one snapshot.

## 4. CAP

- **ACID consistency** means constraints hold after a transaction. **CAP consistency** means every read returns the most recent write (or an error).
  Same letter, different promise.
- Today the project runs on one PostgreSQL server, so there is no network partition between database nodes to reason about.
- If it were replicated, writes go to the primary; a primary that cannot reach its synchronous standby waits, which is the CP choice.
  Reads from an asynchronous replica may be stale, which is the AP trade-off.
- Not partition-tolerant today (single-process state): the Socket.IO rooms and the rate-limit counters live in one server's memory.

## 5. Which store for which data

| Store | Fits this project for |
|---|---|
| PostgreSQL | users, events, registrations: every fact that must balance, with constraints |
| MongoDB | an event activity or audit log; documents of varying shape, read whole |
| Neo4j | "students who attended this event also attended...": recommendations over connected data |
