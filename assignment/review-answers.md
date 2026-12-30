# Review questions: answers for the Campus Events Hub

**Q1. A table stores `organizer_name` in every event row. Name the three anomalies.**
- Update: Omar changes his name; it is stored in every one of his events, and if one row is missed the table holds two truths.
- Insert: a new organizer account cannot be recorded until they create an event, because the only table is `events`.
- Delete: deleting the only event an organizer created also deletes the fact that the organizer exists.
(Same cause every time: one fact stored in more than one place. In `flat-attendance.csv`, see rows 9, 11 and 2.)

**Q2. Candidate key vs primary key, and one reason to prefer a surrogate key.**
A candidate key is any minimal set of columns that uniquely identifies a row; a table can have several (`users.id` and `users.email`).
The primary key is the one candidate key we choose: never null, never reused. A surrogate key (a generated UUID) is preferred because it
never changes, while a natural key like an email can change or be reissued. The email stays as `UNIQUE` beside it.

**Q3. `order_items` has key (order_id, sku) and a column `item_name`. Which normal form breaks?**
Second normal form: `item_name` depends on `sku` alone, which is part of the key (a partial dependency). Fix: move it to
`menu_items(sku, item_name, unit_santim)` and keep only `qty` in `order_items`. Campus version: `registration_sessions(registration_id, session_name, session_room)`
would break 2NF if the room depended only on the session.

**Q4. One case where duplicating a value is correct, and what keeps the copy correct.**
`events.seats_taken` duplicates the number of registration rows so a booking can be one atomic statement and lists need no `COUNT`.
It is kept correct by changing it only inside the same transaction as the registration, by `CHECK (seats_taken <= capacity)`, and by a test
that compares it with the row count. (The slide's example: the price paid on `order_items`, a different fact from today's price, written once.)

**Q5. The C in ACID vs the C in CAP.**
ACID consistency: after a transaction the database is in a valid state, every declared constraint still holds.
CAP consistency: every read returns the most recent write or an error (linearizability) across the nodes of a distributed system.

**Q6. A courier marks an order delivered while a report is running. Which anomaly, and which level prevents it?**
At READ COMMITTED the report can hit a non-repeatable read (the same row has a new value on its second read), and a phantom if rows are
added meanwhile. REPEATABLE READ prevents both in PostgreSQL by giving the whole report one snapshot. Campus version: an organizer cancels
an event while an attendance report is running.
