# Design notes: every deliberate exception

Normalize first, then duplicate on purpose, and write down which copy is authoritative and what keeps the other in step.

## 1. `events.seats_taken` (a derived counter)

- **Duplicated fact:** the number of rows in `registrations` for that event.
- **Why:** the seat check must be one atomic statement (`UPDATE ... WHERE seats_taken < capacity`), and every event list
  shows seats left. Counting registrations on every read and every booking would be slower and could not be made atomic.
- **Authoritative copy:** the `registrations` rows.
- **What keeps the counter correct:** it changes only inside the same transaction that inserts or deletes the registration;
  `CHECK (seats_taken <= capacity)` is a safety net; a test asserts the counter equals the row count after bookings and cancellations.
- **Known risk:** `registrations.user_id` is `ON DELETE CASCADE`. Deleting a user would remove their registration rows without
  lowering the counter (a test demonstrates this). The app has no "delete user" feature, so it cannot happen today. Before adding one,
  either change the rule to `RESTRICT` and anonymise users instead of deleting them, or add a trigger that decrements the counter.

## 2. `events.has_poster` (a copy of file-system state)

- **Duplicated fact:** whether a poster file exists on disk.
- **Authoritative copy:** the file. The flag is set only after the file is written, and a missing file still answers 404.
- **Cost:** it can go stale if someone deletes the file by hand. Object storage with a cleanup job would remove the need for the flag.

## 3. `users.refresh_token_hash` (one session per user)

Stored as a column, not a table, because we allow one active session per user. Several devices would make this a one-to-many
relationship and need an `auth_sessions` table. Only the SHA-256 hash is stored, never the token.

## 4. `events.ticket_price_santim` (today's price, not history)

It is the current price. Today nothing is paid, so no history is lost. When payments are added, the amount paid must be copied
onto the payment or registration at purchase time (`price_paid_santim`), because the price on the day is a different fact from
the price today. That copy is written once and never updated.

## 5. `events.contact_phone` (not a duplicate)

It is an event-specific contact and can differ from the organizer. There is no `users.phone`, so no transitive dependency exists.
If `users.phone` is added and `contact_phone` always copied it, the column should be removed instead (3NF).

## 6. `events.location` (free text)

The same text ("Main Hall, Building A") can repeat across events. It stays text because a venue has no attributes of its own yet.
If venues get a capacity or address, extract a `venues` table.

## 7. `role`, `category`, `status` as CHECK constraints

Small closed sets that rarely change are cheaper as `CHECK (... IN (...))` than as lookup tables. A set that admins edit at runtime
would need a lookup table.

## 8. Surrogate primary key on `registrations`

The pair `(event_id, user_id)` could be the primary key. A surrogate `id` plus `UNIQUE (event_id, user_id)` was chosen so future tables
(payments, check-ins) can reference one registration with a single column, while the business rule is still enforced.
