# Defense notes (read before presenting)

Seniors care about **why**. Each answer points at the code so you can open it live. For the full walk-through read
`docs/HOW_IT_WORKS.md` first.

## 60-second pitch
Campus Events Hub lets organizers publish events and students reserve seats. It is built to show engineering, not
features: layered security, one consistent error format, safe uploads, a race-free seat counter in **PostgreSQL**, a live
WebSocket feed and an AI helper that fails gracefully. Data formats follow one written standard (`docs/api-standard.md`).

## The questions from the brief

**Why a guard here and not middleware?**
A guard runs *after* Nest knows which handler will run, so it can read `@Roles()` / `@Public()` metadata and the
`ExecutionContext`. Middleware does not know the route's metadata. Middleware is for route-agnostic work (request id,
logging). See `jwt-auth.guard.ts` vs `request-logger.middleware.ts`.

**What happens if two requests hit this endpoint at the same time?** (`POST /events/:id/registrations`)
Postgres decides. Registration is one transaction: `INSERT INTO registrations` (the `UNIQUE (event_id, user_id)`
constraint rejects a duplicate) and then `UPDATE events SET seats_taken = seats_taken + 1 WHERE ... AND seats_taken <
capacity`. The check and the increment are one statement, so two requests can never both take the last seat, even with
several server instances. If the update touches 0 rows the transaction is rolled back (409). Tests: 12 parallel requests for
3 seats give exactly 3 winners, and `seats_taken` always equals the number of registration rows.

**What if the AI service is down or very slow?** (`ai.service.ts`)
`AbortSignal.timeout(8000)` stops waiting (504). Network failure -> 503, provider error -> 502, provider 429 -> 503,
missing key -> 503, empty or invalid answer -> 502. At most 3 calls run at once. Creating an event never depends on AI.
`AI_MODE=mock` works offline.

**How could an attacker abuse this endpoint?** Pick one and walk the README security table. Upload: spoof the
Content-Type (we read magic bytes), send 500 MB (2 MB limit, 413), a decompression bomb (pixel cap), `../../etc/passwd` as the
file name (names come from the event UUID), EXIF/GPS or hidden code (sharp re-encodes), upload to someone else's event (403).
Search: SQL injection (bound parameters, tested with `'; DROP TABLE events; --`).

**What would change with a real database?** It already runs on PostgreSQL. What changed compared with the first
(in-memory) version: services became `async` repositories; the migration creates tables with `UNIQUE`, `CHECK` and
`FOREIGN KEY` constraints; seat booking became an atomic `UPDATE` inside a transaction; filtering, sorting and
pagination moved into SQL. Still to do for production: Redis for shared rate-limit counters, object storage for posters,
a backup plan.

**Why is this work done in a queue and not inside the request?**
I chose WebSocket, not BullMQ, so this is about *when I would add one*: sending confirmation emails or processing many large
images. Those are slow, can fail and need retries, and must not delay the HTTP response. Here the image work is one small
file and the user needs the result immediately.

## Day 76 questions (data formats)

| Question | Answer |
|---|---|
| Why santim integers? | floats cannot store most decimals exactly; sums drift and reports stop balancing. `ticketPriceSantim: 15000` is exact. |
| Why UTC with a trailing Z? | one spelling of one instant; no guessing the server's time zone. Convert to Addis Ababa (UTC+3) only for display. |
| Why 422 and not 400? | 400 = the request could not even be read (bad JSON). 422 = readable but the content is not acceptable; the body lists each field with a JSON pointer and the rule that failed. |
| Parsing vs validating? | `JSON.parse` succeeding means well-formed text, not acceptable data. Validation (step 3) is where input becomes trusted. |
| Why validate in the app *and* the database? | the app gives good error messages; database constraints guarantee the data even if a bug skips validation. |
| `null` vs `""` vs absent? | `null` = deliberately no phone; `""` = invalid; absent = default on create, unchanged on update. |
| Why `additionalProperties: false` / `forbidNonWhitelisted`? | stops clients setting server-owned fields (`status`, `organizerId`): mass assignment. |
| What would break with CSV from Excel? | BOM in the first header, dropped leading zeros, `9.00719E+15` for long numbers, semicolon separators. Strip the BOM, treat everything as text, convert deliberately. |

## Design choices you must be able to justify

| Choice | Why |
|---|---|
| Global JWT guard + `@Public()` | secure by default: forgetting a decorator cannot expose a route |
| Role read from the database, not the token | demotion/deletion works immediately; cost: one indexed lookup per request |
| Refresh token hashed with sha256, not bcrypt | a JWT is long and high-entropy; bcrypt only reads 72 bytes |
| Dummy bcrypt compare on unknown email | equal timing for "no such user" and "wrong password" |
| 404 for hidden drafts, 403 for visible-but-not-yours | do not confirm that someone else's draft exists |
| `EventPolicy` as pure functions + the same rule in the SQL `WHERE` | one place for permission rules; a test proves the two agree |
| Atomic `UPDATE ... WHERE seats_taken < capacity` in a transaction | the database, not JavaScript, guarantees nobody gets the last seat twice |
| Constraints in the migration (UNIQUE, CHECK, FK) | second layer: data stays valid even if application code has a bug |
| `synchronize: false` + migrations | the schema changes only through reviewed, versioned SQL |
| Domain events between events and realtime | avoids circular dependency; business code knows nothing about sockets |
| Interceptor for the response envelope | only an interceptor sees the value *after* the handler |
| Exception filter registered globally | one error shape for every failure source |
| WebSocket handshake middleware for auth | the connection does not exist until the token and user are verified |
| Guards skip non-HTTP contexts | sockets authenticate once at connection; HTTP guards read headers sockets do not have |
| Named-field copying in `update()` | never spread a request object into a domain object |

## Walk-through for the live demo (about 6 minutes)

1. `/docs` -> register a student -> login (show 15 min `expiresIn`, no password in the response).
2. Student `POST /events` -> **403**. Organizer creates (send `contactPhone: "0911234567"`, see it come back as `+251...`),
   then publishes. Student cannot see another organizer's draft (404).
3. **Show Postgres:** `psql -d campus_events -c "select title, status, seats_taken from events"`; restart the server and show the data is still there.
4. Two terminals with a tiny socket client (README snippet): subscribe, then RSVP: the seat count updates live.
5. Upload a real image (201, WebP) then `notes.txt` renamed `a.png` (**415**).
6. Send a bad body: show the **422** with `errors[].pointer` and the matching log line.
7. Run `npm test` (all green).

## Honest reflection (1 minute)
- Rate-limit counters are per process; with several servers they would move to Redis.
- Posters are stored on local disk and are not deleted when an event is deleted (object storage + cleanup would fix it).
- No email or queue yet; I would add BullMQ + Redis for notifications.
- No CI yet; I would add a GitHub Action running `npm test` against a Postgres service container.
