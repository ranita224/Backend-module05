# How it works: the logic, step by step

Read this top to bottom once. Each section says **what happens**, **in which file**, and **why it is done this way**.

## 1. What happens when the server starts

1. `main.ts` loads `.env` (dotenv), builds the Nest app and calls `configureApp`.
2. `config/env.ts` validates every environment variable **before anything else**. Missing or weak JWT secrets, a bad
   `DATABASE_URL`, placeholder secrets in production: the app refuses to boot. *Why:* a crash at startup is better than an
   insecure app that runs.
3. `database.module.ts` connects to PostgreSQL and runs the **migration** (`migrations/...-initial-schema.ts`), which
   creates the tables `users`, `events`, `registrations` with their constraints. `synchronize` is off: the ORM never
   changes tables on its own.
4. `seed.service.ts` (only when `SEED_DEMO_DATA=true`) inserts demo users and events. It runs after all modules are
   ready so users exist before the events that point to them, and uses `ON CONFLICT DO NOTHING`, so restarting never
   duplicates anything.
5. `configureApp` adds the request-id middleware, Helmet, CORS, the `/api` prefix and Swagger at `/docs`.

## 2. The journey of one request: `POST /api/events/:id/registrations` (take a seat)

| # | Step | File | What it does |
|---|---|---|---|
| 1 | Middleware | `request-logger.middleware.ts` | gives the request an id, returns it as `X-Request-Id`, logs one line when the response is sent |
| 2 | Guard: rate limit | `http-throttler.guard.ts` | counts requests per IP; over the limit -> 429 before any work is done |
| 3 | Guard: login | `jwt-auth.guard.ts` + `jwt.strategy.ts` | verifies the token (HS256, not expired), then **loads the user from the database**; unknown user -> 401 |
| 4 | Guard: role | `roles.guard.ts` | checks `@Roles()` (none on this route, so any logged-in user passes) |
| 5 | Pipe | `ParseUUIDPipe` | the `:id` must be a UUID, else 400 |
| 6 | Handler | `registrations.controller.ts` | one line: calls the service. No rules here |
| 7 | Service | `registrations.service.ts` | the logic, see section 4 |
| 8 | Interceptor | `response.interceptor.ts` | wraps the result: `{ success: true, data }` |
| - | Any error | `all-exceptions.filter.ts` | whatever failed at any step leaves in ONE format, with no stack trace |

Why the order matters: cheap checks come first (rate limit), then identity, then permission, then input validation,
then business rules. An attacker without a token never reaches the validation or the database queries of the handler.

## 3. Authentication logic (`auth.service.ts`)

- **Register:** hash the password with bcrypt (cost 12, asynchronous so the server stays responsive), insert the user.
  The role is always `student`; `role` in the body is rejected (422). The `UNIQUE(email)` constraint decides who wins if two
  people register the same email at the same moment (409 for the loser).
- **Login:** find the user, compare passwords. If the email does not exist we still run a bcrypt comparison against a dummy
  hash, so "no such user" and "wrong password" take the same time and give the same 401 message (no account discovery).
- **Tokens:** access token (15 min) holds only the user id. Refresh token (7 days) has its own secret and a random `jti`.
- **Refresh:** the refresh token is checked against its **SHA-256 hash** in the database, then replaced by a new pair
  (rotation). If an *old* refresh token shows up again, someone copied it: the session is revoked.
  *Why SHA-256 and not bcrypt:* a JWT is long and random, and bcrypt only reads the first 72 bytes.
- **Role changes apply immediately:** `jwt.strategy.ts` reads the role from the database on every request, so demoting
  or deleting a user does not wait 15 minutes for a token to expire.

## 4. Taking a seat: the part PostgreSQL solves (`registrations.service.ts`)

The problem: 300 students click "register" at the same moment for the last 5 seats.

```
BEGIN;
INSERT INTO registrations (id, event_id, user_id) VALUES (...);
   -- UNIQUE (event_id, user_id): a second registration by the same person fails here (409)

UPDATE events SET seats_taken = seats_taken + 1
 WHERE id = $1 AND status = 'published' AND seats_taken < capacity AND starts_at > now()
RETURNING capacity, seats_taken;
   -- 0 rows updated => full, cancelled or started => throw 409 => the INSERT above is rolled back
COMMIT;
```

- The check ("is there a seat?") and the change ("take it") are **one SQL statement**. Postgres locks the row while it
  runs, so two requests can never both see "1 seat left" and both take it. This works even with several server instances.
- The two statements are in **one transaction**: either the person gets a registration *and* a seat, or neither.
- The database also has `CHECK (seats_taken <= capacity)` as a last safety net.
- Only **after COMMIT** do we notify live subscribers, so nobody ever sees numbers from a rolled-back transaction.
- Test: `test/events.e2e-spec.ts` sends 12 simultaneous requests for 3 seats: exactly 3 succeed, 9 get 409, and
  `test/database.e2e-spec.ts` checks `seats_taken` equals the number of registration rows.

## 5. Who may see or change what (`event.policy.ts`)

One small class answers every permission question:

| | Student | Organizer | Admin |
|---|---|---|---|
| see published/cancelled events | yes | yes | yes |
| see a **draft** | no | only own | all |
| edit / publish / cancel / delete / upload poster / see attendees | no | only own | all |

- A hidden draft answers **404**, exactly like a missing event, so nobody learns that it exists. An event you can see
  but do not own answers **403**.
- Lists apply the same rule **inside the SQL `WHERE`**, so the totals and page numbers never count events you cannot see.
  A test checks that the list rule and the single-event rule agree for every role and status.

## 6. Poster upload (`media/`)

1. Guards run first: no token or wrong role means the file is never read.
2. Multer reads the file into memory with a hard **2 MB** limit (413 above it).
3. `ImageFilePipe` checks the file's **first bytes** (magic numbers) for JPEG, PNG or WebP. The file name and the
   `Content-Type` header are ignored because the client controls both (415 otherwise).
4. The service checks that you own the event, then **sharp** decodes and re-encodes the picture to WebP (max 1200 px plus a
   320 px thumbnail). Re-encoding drops EXIF/GPS data and anything hidden in the original; a pixel cap stops decompression
   bombs (422 if the image cannot be decoded).
5. The file name is built from the event id, never from the upload (no path traversal).

## 7. Live seat counts (`realtime/`)

- The client connects to Socket.IO namespace `/events` with `auth: { token }`. A **handshake middleware** verifies the token
  and loads the user *before* the connection exists; bad token -> `connect_error`.
- `event:subscribe { eventId }` joins the room `event:<id>` if the user is allowed to see that event (same policy).
- `EventsService` and `RegistrationsService` only emit in-process events (`event.seats.changed`, ...). The gateway
  listens. *Why:* the business code knows nothing about sockets, and there is no circular dependency.

## 8. AI description helper (`ai/`)

Organizer/admin only, 5 calls per minute. The user's text is fenced inside `<event>` tags and treated as data. The call
has an **8 second timeout**; every failure becomes a clear status (504 timeout, 503 unreachable/busy, 502 bad answer), at most
3 calls run at once, and the answer is cleaned and capped. Creating events never depends on the AI. `AI_MODE=mock` makes it
work offline.

## 9. Validation and errors (`docs/api-standard.md` has the full contract)

`ValidationPipe` (whitelist, forbid unknown fields, transform) turns bad input into **422** with a list
`{ pointer, rule, message }`; the exception filter keeps one envelope for every error. Phone numbers are normalised
(`09...` -> `+251...`) and money is integer santim. The same rules exist twice on purpose: application validation gives the
client a good message, **database constraints guarantee the data** if a bug ever skips the first layer.

## 10. What PostgreSQL changed compared with the in-memory version

| Before (Maps in memory) | Now (PostgreSQL) |
|---|---|
| data lost on every restart | data persists; the migration creates the schema |
| "no `await` between check and write" kept seats safe | one atomic `UPDATE ... WHERE seats_taken < capacity` inside a transaction |
| duplicate email/registration checked in code | `UNIQUE` constraints (race-proof) |
| list filtering and sorting in JavaScript | `WHERE`/`ORDER BY`/`LIMIT` in SQL, counted by the database |
| permissions only in code | permissions in code **plus** `CHECK`/`FOREIGN KEY` constraints underneath |
| services were synchronous | services are `async` and talk to the database through TypeORM repositories |
