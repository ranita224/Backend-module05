# Campus Events Hub API

Built by **ranita224**

NestJS capstone project backed by **PostgreSQL**. **Organizers** publish campus events, **students** register for a seat,
everyone sees **live seat counts**, organizers upload **posters**, and an **AI** helper drafts event descriptions.

> New here? Read `docs/HOW_IT_WORKS.md` (the logic, step by step), `docs/api-standard.md` (the data contract) and
> `data-pack/` (Day 76 data formats exercise).

## Quick start

You need **Node.js 20+** and **PostgreSQL 14+** (installed locally, or run `docker compose up -d` using the included
`docker-compose.yml`).

```bash
npm install
cp .env.example .env        # Windows PowerShell: copy .env.example .env
# open .env and replace YOUR_PASSWORD (twice) with your PostgreSQL password
npm run db:create           # creates the campus_events and campus_events_test databases
npm run start:dev
```

- API: `http://localhost:3000/api`
- Swagger UI (try every endpoint): `http://localhost:3000/docs`
- Also included: `requests.http` (VS Code "REST Client" extension).

The tables are created automatically by a migration when the app starts, and demo users/events are added because
`.env.example` has `SEED_DEMO_DATA=true`. Data now **survives restarts**.

For anything real, generate your own JWT secrets:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

### Look inside the database

```bash
psql -U postgres -d campus_events -c "\dt"
psql -U postgres -d campus_events -c "select title, status, seats_taken, capacity from events"
```

### Demo accounts (only when `SEED_DEMO_DATA=true`, password = `SEED_PASSWORD`, default `ChangeMe123`)

| Email | Role |
|---|---|
| admin@campus.edu | admin |
| organizer@campus.edu | organizer (owns the 4 seeded events) |
| organizer2@campus.edu | organizer |
| student@campus.edu | student |

### Scripts

| Command | What it does |
|---|---|
| `npm run db:create` | create the development and test databases if missing |
| `npm run start:dev` | run with auto-reload |
| `npm run build` / `npm run start:prod` | compile to `dist/` and run it |
| `npm test` | 130+ unit and end-to-end tests (uses the `_test` database) |
| `npm run lint` | oxlint (0 warnings) |

## Environment variables

Validated at startup (`src/config/env.ts`). The app **refuses to boot** with missing or weak settings.

| Variable | Default | Meaning |
|---|---|---|
| `NODE_ENV` | development | `development`, `production` or `test` |
| `PORT` | 3000 | HTTP port |
| `DATABASE_URL` | required | `postgres://user:password@localhost:5432/campus_events` |
| `TEST_DATABASE_URL` | local `campus_events_test` | used by `npm test`; **wiped before every test file**, its name must end in `_test` |
| `DATABASE_SSL` | false | set true for hosted databases that require TLS |
| `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` | required | 32+ chars, must differ |
| `JWT_ACCESS_TTL_SECONDS` / `JWT_REFRESH_TTL_SECONDS` | 900 / 604800 | token lifetimes (15 min / 7 days) |
| `BCRYPT_ROUNDS` | 12 | password hashing cost |
| `CORS_ORIGINS` | empty | comma-separated allowed browser origins |
| `THROTTLE_TTL_MS` / `THROTTLE_LIMIT` | 60000 / 60 | global rate limit per IP |
| `AUTH_THROTTLE_LIMIT` | 5 | login/register/refresh attempts per window |
| `AI_THROTTLE_LIMIT` | 5 | AI calls per window |
| `AI_MODE` | mock | `mock` (offline) or `live` (Anthropic API) |
| `AI_API_KEY` / `AI_MODEL` / `AI_TIMEOUT_MS` | empty / claude-haiku-5-5 / 8000 | live AI settings |
| `UPLOAD_DIR` | ./uploads | where processed posters are stored |
| `SWAGGER_ENABLED` | true (false in production) | serve `/docs` |
| `SEED_DEMO_DATA` / `SEED_PASSWORD` | false / empty | demo users and events (blocked in production) |

## Architecture

```
src/
  main.ts, app.setup.ts, app.module.ts   bootstrap, helmet/CORS/Swagger, global guards/pipe/filter/interceptor
  config/        env validation
  database/      TypeORM connection, migration (the schema as SQL), seed, Postgres error helpers
  common/        middleware, exception filter, response interceptor, pagination, canonical forms, validation errors
  auth/          register, login, refresh, logout, JWT strategy, guards, decorators
  users/         user entity/service, /users/me, admin user management
  events/        event entity, CRUD, visibility/ownership policy, atomic seat accounting
  registrations/ RSVP with capacity (transaction), attendee list
  media/         poster upload (size + magic-byte check + sharp)
  realtime/      Socket.IO gateway for live seats
  ai/            AI description endpoint (timeout, error mapping, back-pressure)
data-pack/       Day 76: JSON, JSON Schema, bad payloads, CSV
docs/            HOW_IT_WORKS.md, api-standard.md, DEFENSE.md
```

Seven feature modules, each with its own controller (or gateway) and service. **Controllers only do HTTP**; rules live
in services. Dependency arrows only point one way, and `events` talks to `realtime` through **domain events**
(`EventEmitter`) so there are no circular dependencies.

### Database schema

```
users (id uuid PK, email UNIQUE, full_name, role CHECK, password_hash, refresh_token_hash, created_at)
events (id uuid PK, title, description, category CHECK, location, starts_at timestamptz, capacity CHECK > 0,
        seats_taken CHECK <= capacity, ticket_price_santim CHECK >= 0, contact_phone CHECK +251 form,
        status CHECK, organizer_id FK -> users, has_poster, created_at, updated_at)
registrations (id uuid PK, event_id FK -> events, user_id FK -> users, UNIQUE (event_id, user_id), created_at)
```

### Request lifecycle: where each piece sits and why

```
Request > Middleware > Guards > Interceptor > Pipe > Handler > Interceptor > Response
                                  (any error) -> Exception filter
```

| Piece | File | Job |
|---|---|---|
| Middleware | `common/middleware/request-logger.middleware.ts` | needs no user or route knowledge: request id + access log |
| Guard 1 | `HttpThrottlerGuard` | rate limit before spending any CPU on auth |
| Guard 2 | `auth/guards/jwt-auth.guard.ts` | is the caller logged in? (global, `@Public()` opts out) |
| Guard 3 | `auth/guards/roles.guard.ts` | is the role allowed? (`@Roles()`) |
| Interceptor | `common/interceptors/response.interceptor.ts` | wraps the result on the way out |
| Pipes | global `ValidationPipe`, `ParseUUIDPipe`, `ImageFilePipe` | validate/transform input |
| Exception filter | `common/filters/all-exceptions.filter.ts` | one error format, no stack traces |

### Response format

```json
{ "success": true, "data": { }, "meta": { "total": 8, "page": 1, "limit": 10, "totalPages": 1 } }
```
```json
{ "success": false, "error": { "statusCode": 422, "code": "VALIDATION_FAILED", "message": "Validation failed",
  "errors": [ { "pointer": "/capacity", "rule": "min", "message": "capacity must not be less than 1" } ],
  "path": "/api/events", "timestamp": "2028-03-15T08:22:41.000Z", "requestId": "..." } }
```

### Data standards (Day 76, details in `docs/api-standard.md`)

Money is integer **santim** (`ticketPriceSantim: 15000`), timestamps are **UTC ending in Z**, phones are stored as
**+2519XXXXXXXX** (`09...` is accepted and normalised), ids are **strings**, `null` / `""` / absent mean three different
things, and validation happens **once, at the boundary** (422 with a JSON pointer per field).

## Endpoints

All routes need `Authorization: Bearer <accessToken>` unless marked public.

| Method | Path | Who | Notes |
|---|---|---|---|
| GET | `/api/health` | public | liveness |
| POST | `/api/auth/register` | public | creates a **student**, 201 |
| POST | `/api/auth/login` | public | returns access + refresh token |
| POST | `/api/auth/refresh` | public | rotates refresh token |
| POST | `/api/auth/logout` | any | revokes refresh token |
| GET | `/api/users/me` | any | own profile |
| GET | `/api/users` | admin | paginated |
| PATCH | `/api/users/:id/role` | admin | not on yourself |
| GET | `/api/events` | any | `category, status, search, upcoming, sortBy, order, page, limit` (filtered in SQL) |
| GET | `/api/events/:id` | any | drafts only for owner/admin (else 404) |
| POST | `/api/events` | organizer, admin | created as `draft`, 201; optional `ticketPriceSantim`, `contactPhone` |
| PATCH | `/api/events/:id` | owner, admin | edit, `status: published/cancelled` |
| DELETE | `/api/events/:id` | owner, admin | 204; 409 if people are registered |
| POST | `/api/events/:id/registrations` | any | take a seat (transaction), 201; 409 duplicate/full/closed |
| DELETE | `/api/events/:id/registrations/me` | any | cancel, 204 |
| GET | `/api/events/:id/registrations` | owner, admin | attendee list (personal data) |
| GET | `/api/registrations/me` | any | my registrations |
| POST | `/api/events/:id/poster` | owner, admin | multipart field `file`, JPEG/PNG/WebP, max 2 MB |
| GET | `/api/events/:id/poster?size=full\|thumb` | any | WebP image |
| POST | `/api/ai/event-description` | organizer, admin | `{ title, category, keyPoints? }` |

### WebSocket (Socket.IO, namespace `/events`)

```js
const socket = io('http://localhost:3000/events', { auth: { token: accessToken } });
const ack = await socket.emitWithAck('event:subscribe', { eventId });   // { ok, seatsLeft, ... }
socket.on('seats:updated', (p) => console.log(p));    // { eventId, capacity, seatsTaken, seatsLeft }
socket.on('event:updated', ...); socket.on('event:cancelled', ...);
socket.on('exception', (e) => console.log(e.message));
```

### Status codes used

200 OK, 201 created, 204 deleted, 400 malformed JSON/id, 401 not logged in / bad token, 403 role or ownership,
404 not found (also for hidden drafts), 409 conflict (duplicate, full, bad status change), 413 file too big,
415 not a real image, 422 validation failed (with field errors) or undecodable image, 429 rate limited, 502/503/504 AI problems.

## Security: threats considered and how each is stopped

| Threat | Defence |
|---|---|
| Secrets leaked in Git | `.env` is git-ignored; only `.env.example` (placeholders) is committed; the app refuses weak/placeholder secrets in production |
| Stolen database / plain-text passwords | bcrypt (cost 12), never returned: responses use `toPublicUser`; a test reads the table and checks the hash |
| bcrypt 72-byte truncation | passwords limited to 8-72 chars by DTO |
| Brute-force login | 5 attempts/min on `/auth/*`, 60/min globally (429) |
| User enumeration | same 401 message for unknown email and wrong password; a dummy hash keeps timing equal |
| Forged / expired / wrong-algorithm tokens | HS256 pinned, expiry enforced (15 min), separate secrets for access and refresh tokens |
| Stolen refresh token | rotation on every refresh; reusing an old token revokes the session; stored only as sha256 |
| Role changes not applying | role is read from the database on every request, not from the token |
| Privilege escalation via body | `whitelist + forbidNonWhitelisted`: `role`, `organizerId`, `status` in a create body give 422; new accounts are always students |
| Unprotected routes | global JWT guard: every route is private unless it says `@Public()` |
| Accessing other people's data (IDOR) | `EventPolicy`; hidden drafts answer 404 like missing ones; attendee lists only for owner/admin |
| SQL injection | TypeORM bound parameters everywhere, sort fields from an allow-list, `ILIKE` wildcards escaped; a test sends `'; DROP TABLE events; --` |
| Invalid data reaching storage | DTO validation first, then `CHECK`/`UNIQUE`/`FOREIGN KEY` constraints as a second layer |
| Malicious file upload | 2 MB limit, magic-byte check (not extension, not Content-Type), sharp re-encodes to WebP (strips metadata and hidden payloads), pixel cap against decompression bombs, server-generated file names |
| Overselling seats (race condition) | one atomic `UPDATE ... WHERE seats_taken < capacity` inside a transaction, tested with 12 simultaneous requests |
| AI abuse / cost / slowness | 5 calls/min, role-restricted, 8 s timeout, max 3 in flight, output cleaned and capped, prompt fences user text |
| Prompt injection | user text is treated as data in `<event>` tags, angle brackets stripped, AI output is never executed or trusted |
| XSS / clickjacking / sniffing | helmet headers (CSP, nosniff, frameguard, HSTS), API returns JSON only |
| Cross-origin abuse | CORS allow-list from env; empty = none |
| Information leaks | unknown errors become a generic 500; stack traces only in server logs; query strings are not logged |
| Log injection | client `X-Request-Id` accepted only if it matches `^[A-Za-z0-9-]{8,64}$` |
| WebSocket abuse | JWT checked in the handshake (token never in the URL), payloads validated, same visibility rules as HTTP |
| Blocking the event loop | bcrypt, sharp, database calls, fetch and file I/O are all async |

Known limits (see `docs/DEFENSE.md`): rate-limit counters are per process, uploaded posters are stored on local disk,
no CSRF protection needed because tokens are sent in headers (not cookies).

## Tests

`npm test` runs unit tests (policy, canonical forms, validation errors, magic-byte detection, exception filter, env
validation, AI failure modes), the **data pack** tests (schema, bad payloads, CSV round trip) and end-to-end tests that boot the
full app against a real PostgreSQL test database (auth, RBAC, listing, concurrency, constraints, upload, WebSocket,
rate limits).
