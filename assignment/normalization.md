# Day 77 in-class exercise: normalize and draw

Domain: Campus Events Hub. The sheet `flat-attendance.csv` is one flat table of 12 rows, deliberately unnormalized:
one row per student registration, with everything about the student, the event and the organizer repeated.

## 1. Three anomalies, with rows from the sheet

**Update anomaly.** Omar Organizer's phone number is stored in 8 rows (1, 2, 4, 5, 6, 8, 9, 10). Row 9 already
disagrees: `+251911000112`, while the other seven say `+251911000111`. The same kind of drift exists in names: row 5
spells the event "AI and Machine Learning Workshop" while rows 1, 2 and 6 write "AI & Machine Learning Workshop".

**Insert anomaly.** The only table is registrations, so nothing can be stored about an event nobody has registered for.
A new event (for example "Robotics Open Day" by Olivia) has no row to live in, and a new student cannot exist until they
register for something.

**Delete anomaly.** "Poetry & Coffee Evening" appears only in row 11. If Yonas cancels and row 11 is deleted, the event,
its location (Student Cafe) and its price (2500) all disappear. Row 2 is the only row for Dawit Tesfaye, so deleting it
also erases the fact that Dawit exists.

Single cause: one fact is stored in more than one place.

## 2. First normal form (1NF): atomic values, no repeating groups

Violation: the `sessions` column holds several values in rows 1, 4 and 10 (for example `ML Lab; Q&A`).
Fix: one row per (row_id, session). The 12 rows become 15 rows, and the key becomes **(row_id, session)**.

```
flat_1nf(row_id, session, student_email, student_name, event_title, event_starts_at, location,
         organizer_name, organizer_email, organizer_phone, ticket_price_santim, registered_at)
PK (row_id, session)
```

| row_id | session | (other columns repeated) |
|---|---|---|
| 1 | ML Lab | ... |
| 1 | Q&A | ... |
| 2 | ML Lab | ... |
| 4 | CV Clinic | ... |
| 4 | Employer Talks | ... |

## 3. Second normal form (2NF): no partial dependency on part of a composite key

With the key (row_id, session), every column except `session` depends on `row_id` alone. That is a partial dependency,
so those columns move out:

```
attendance(row_id PK, student_email, student_name, event_title, event_starts_at, location,
           organizer_name, organizer_email, organizer_phone, ticket_price_santim, registered_at)

attendance_sessions(row_id FK -> attendance.row_id, session)
PK (row_id, session)
```

`attendance_sessions` has no non-key columns, so nothing can depend on only part of its key.

## 4. Third normal form (3NF): no transitive dependency

Non-key columns that depend on another non-key column:

- `student_email` determines `student_name`.
- the event (`event_title` + `event_starts_at`) determines `location`, `ticket_price_santim` and `organizer_email`.
- `organizer_email` determines `organizer_name` and `organizer_phone`.

Each of those determinants gets its own relation. Students and organizers are both people, so one `users` relation holds them.
Following the course default, every table gets a surrogate primary key and the natural key stays as `UNIQUE` beside it:

```
users(id PK, email UNIQUE, full_name, phone NULL)
events(id PK, title, starts_at, location, ticket_price_santim,
       organizer_id FK -> users.id, UNIQUE (title, starts_at))
registrations(id PK, event_id FK -> events.id, user_id FK -> users.id,
              registered_at, UNIQUE (event_id, user_id))
registration_sessions(registration_id FK -> registrations.id, session_name,
                      PK (registration_id, session_name))
```

Check, one column at a time: every non-key attribute depends on the key, the whole key, and nothing but the key.
Each fact is now stored once: Omar's phone in one row of `users`, the Poetry evening in one row of `events`.

## 5. Keys

| Relation | Primary key | Foreign keys | Other candidate keys |
|---|---|---|---|
| users | id | none | email |
| events | id | organizer_id -> users.id | (title, starts_at) |
| registrations | id | event_id -> events.id, user_id -> users.id | (event_id, user_id) |
| registration_sessions | (registration_id, session_name) | registration_id -> registrations.id | none |

## 6. Delete rules, with a reason for each

| Foreign key | Rule | Why |
|---|---|---|
| events.organizer_id -> users.id | RESTRICT | Events are history. An organizer who owns events must not silently vanish; deactivate the account instead. |
| registrations.event_id -> events.id | CASCADE | A registration has no meaning without its event. (The API already refuses to delete a published event that has registrations, so this only fires for drafts and cancelled events.) |
| registrations.user_id -> users.id | CASCADE | A deleted student's registrations go with them. In the real schema this needs care, see `design-notes.md`. |
| registration_sessions.registration_id -> registrations.id | CASCADE | Weak entity: a session choice has no identity without its registration. |

## 7. ER diagram and reading it aloud

The crow's-foot diagram is in `er-diagram.md` (second diagram). Read in both directions:

- A user organizes zero or more events; an event is organized by exactly one user.
- A user makes zero or more registrations; a registration is made by exactly one user.
- An event receives zero or more registrations; a registration is for exactly one event.
- A registration chooses one or more sessions; a session choice belongs to exactly one registration.
- `users` and `events` are many-to-many, and `registrations` is the junction table that makes that storable.

## 8. Acceptance checklist

- [x] Each anomaly is named with specific rows (9, 5, 11, 2).
- [x] Every relation has a primary key; no repeating group survives 1NF.
- [x] No non-key attribute depends on part of a key or on another non-key column.
- [x] Every relationship can be read aloud in both directions.
- [x] Every foreign key has a delete rule and a reason.
