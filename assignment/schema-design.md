# Mini-project: relational schema design for the Campus Events Hub

This is the schema that runs in PostgreSQL (`campus-events-hub/src/database/migrations`). The diagram is in
`er-diagram.md`. Deliberate exceptions to 3NF are explained in `design-notes.md`.

## 1. Finding the entities

Requirements: organizers create and publish events; students register for a seat; organizers upload a poster; users
have a role (admin, organizer, student); users log in and can refresh their session.

| Noun | Decision | Reason |
|---|---|---|
| user (student, organizer, admin) | entity: `users` | many instances, many attributes; the role is an attribute |
| event | entity: `events` | many instances, many attributes |
| registration (a seat) | entity: `registrations` | links a user to an event; resolves many-to-many |
| poster | attribute (`has_poster`) | one file per event, no attributes of its own |
| role, category, status | attributes with a CHECK | small closed sets; a lookup table would add a join for no benefit |
| refresh token | attribute (`refresh_token_hash`) | one active session per user |

Verbs: a user organizes an event; a user registers for an event.

## 2. Relation list in 3NF (keys marked)

```
users(id PK, email UNIQUE, full_name, role, password_hash, refresh_token_hash NULL, created_at)

events(id PK, title, description, category, location, starts_at, capacity, seats_taken,
       ticket_price_santim, contact_phone NULL, status, organizer_id FK -> users.id,
       has_poster, created_at, updated_at)

registrations(id PK, event_id FK -> events.id, user_id FK -> users.id, created_at,
              UNIQUE (event_id, user_id))
```

Surrogate UUID primary keys everywhere; the natural keys (`email`, `(event_id, user_id)`) are kept as `UNIQUE`.

## 3. Relationships, read in both directions

- A user organizes zero or more events; an event is organized by exactly one user (1:N).
- A user makes zero or more registrations; a registration is made by exactly one user (1:N).
- An event receives zero or more registrations; a registration is for exactly one event (1:N).
- Therefore users and events are many-to-many, resolved by `registrations`, which also carries the extra column `created_at`.

## 4. The three kinds of integrity, and where each is enforced

| Integrity | Rule | Enforced by |
|---|---|---|
| Entity | every row is identifiable | `PRIMARY KEY` on all three tables |
| Entity | one account per email | `UNIQUE (email)` |
| Entity | one seat per person per event | `UNIQUE (event_id, user_id)` (`uq_registration_event_user`) |
| Referential | an event has an existing organizer | `events.organizer_id REFERENCES users(id)` |
| Referential | a registration has an existing event and user | two foreign keys on `registrations` |
| Domain | role, category, status are from closed sets | `CHECK (... IN (...))` |
| Domain | capacity is positive | `CHECK (capacity > 0)` |
| Domain | seats never exceed capacity | `CHECK (seats_taken >= 0 AND seats_taken <= capacity)` |
| Domain | price is not negative | `CHECK (ticket_price_santim >= 0)` |
| Domain | phone is in `+2519XXXXXXXX` form or NULL | `contact_phone_canonical` CHECK |

NULL means unknown or not applicable, never zero and never `""`: `contact_phone` NULL = no contact phone;
`refresh_token_hash` NULL = logged out. Neither nullable column is `UNIQUE`, so the "many NULLs allowed" rule never bites.

## 5. Normal-form check, table by table

- **users:** `id` determines every column; `email` is also a candidate key. Every determinant is a candidate key, so it is in BCNF.
- **events:** `id` determines every column. No other stored column determines anything: `location`, `organizer_id`, `status`
  and `category` do not determine other stored attributes. In 3NF, apart from the deliberate copies listed in `design-notes.md`.
- **registrations:** `id` determines the rest; `(event_id, user_id)` is a second candidate key. In BCNF.

## 6. Delete rules (verified against the database by `test/schema-design.e2e-spec.ts`)

| Foreign key | Rule in the schema | Reason |
|---|---|---|
| events.organizer_id -> users.id | NO ACTION (refuses the delete, same effect as RESTRICT) | Events are history; an organizer who owns events cannot be removed. Deactivate instead. |
| registrations.event_id -> events.id | CASCADE | A registration is meaningless without its event. The API blocks deleting a published event that has registrations (409). |
| registrations.user_id -> users.id | CASCADE | Deleting a student removes their registrations. **Caveat:** it does not lower `events.seats_taken`, see `design-notes.md` note 1. |

## 7. Design review checklist

| Question | Answer |
|---|---|
| Does every table have a primary key? | Yes, checked by a test that reads the PostgreSQL catalog. |
| Does every foreign key have a matching primary key and a stated delete rule? | Yes, three foreign keys, three rules (section 6). |
| Can every relationship be read aloud in both directions? | Yes (section 3). |
| Is every fact stored once, or is the duplicate documented? | Yes. Duplicates: `seats_taken`, `has_poster` (see `design-notes.md`). |
| Does every column have a type, a nullability and, where needed, a CHECK? | Yes (section 4). |
| Could another student build this schema from the diagram alone? | Yes: the diagram, this file and the migration describe the same three tables. |

## 8. Possible next version (not built)

- `venues(id, name, building, capacity)` with `events.venue_id`, if a location needs its own attributes.
- `payments(id, registration_id, amount_santim, telebirr_ref UNIQUE)` for paid tickets.
- `sessions` per event, so registrations can pick breakout sessions (the exercise schema already models this).
- `auth_sessions(id, user_id, refresh_token_hash, ...)` for several devices per user.
