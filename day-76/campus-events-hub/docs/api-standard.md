# API standard: data contract

How data is written down, sent and checked in the Campus Events Hub API. Every module, test and import
script follows this page. (Day 76 mini-project: the six canonical forms, the validation error envelope and one
worked example of each format.)

## 1. The six canonical forms: decided once

| Concept | Canonical form | Why this form and no other | In this API |
|---|---|---|---|
| Money | integer **santim** (1 ETB = 100 santim): `15000` | exact arithmetic, formatting is a display concern | `ticketPriceSantim`. `145.75` is rejected, `0` means free |
| Currency | `"ETB"` (ISO 4217) | travels with the amount, never assumed | every price is ETB; a second currency would need a `currency` field |
| Timestamp | ISO-8601, **UTC, ends in `Z`**: `"2028-03-15T11:00:00Z"` | sortable as text, no zone guessing | `startsAt`, `createdAt`, `updatedAt`. `...T14:00:00` and `...+03:00` are rejected (422) |
| Local time | `Africa/Addis_Ababa` (UTC+03:00) | converted by the client, for display only | the server never stores or returns local time |
| Phone | `"+251911234567"` | one stored form; accept `09...` and normalise | `contactPhone`. `0911234567` becomes `+251911234567`; `0911-234-567` and `""` are rejected |
| Identifier | string (UUID): `"3f1c9e4a-6d2b-4a7e-9c55-0b8d2a41f7aa"` | a JSON number loses precision past 2^53 | all ids. Never a number |

The database enforces the same rules as a second, independent layer (`CHECK` constraints on phone, price and seats).
Application validation gives good errors; database constraints guarantee the data. We need both.

### null, "" and absent are three different facts

| Spelling | Meaning in this API |
|---|---|
| `"contactPhone": null` | there is **no** contact phone (a deliberate statement; allowed) |
| `"contactPhone": ""` | invalid: an empty string is not a phone number (422) |
| key left out | on `POST`: default (`null`); on `PATCH`: leave it unchanged |

## 2. Where untrusted input becomes trusted

```
1. receive raw bytes      Express (body size cap)
2. deserialize            JSON parser            -> 400 MALFORMED_BODY if not well-formed JSON
3. validate               global ValidationPipe  -> 422 VALIDATION_FAILED with field errors
4. normalise              @NormalisePhone, @Trim -> 09... becomes +251..., spaces trimmed
5. map to a domain type   service copies NAMED fields; it never spreads the request object
6. execute the use case   services (permissions via EventPolicy, rules, transactions)
7. persist                TypeORM -> PostgreSQL  (constraints are layer two)
8. serialize the response ResponseInterceptor    -> { success: true, data, meta? }
```

Steps 2 and 3 are different steps: `JSON.parse` succeeding says the text was well-formed, not that `capacity` is
3 and not -1000. Past step 3 the rest of the system assumes the payload is both well-formed and acceptable.
Server-owned fields (`id`, `status` on create, `organizerId`, `seatsTaken`, timestamps) are set by the server;
sending them is a 422 (`forbidNonWhitelisted`).

## 3. Error envelope

Every error, from any step of the request lifecycle, has this shape:

```json
{
  "success": false,
  "error": {
    "statusCode": 422,
    "code": "VALIDATION_FAILED",
    "message": "Validation failed",
    "errors": [
      { "pointer": "/contactPhone", "rule": "matches", "message": "contactPhone must be an Ethiopian mobile number such as +251911234567 or 0911234567" },
      { "pointer": "/ticketPriceSantim", "rule": "isInt", "message": "ticketPriceSantim must be an integer number" },
      { "pointer": "/status", "rule": "whitelistValidation", "message": "property status should not exist" }
    ],
    "path": "/api/events",
    "timestamp": "2028-03-15T08:22:41.000Z",
    "requestId": "9b2d6c1e-5f0a-4e43-8a7b-1c9d3e5f7a20"
  }
}
```

A client can fix `/ticketPriceSantim must be an integer`. It cannot fix "invalid request". `pointer` is a JSON
Pointer (RFC 6901) into the request body or query string; `rule` is the validator that failed.

| Status | `code` | When |
|---|---|---|
| 400 | `MALFORMED_BODY`, `BAD_REQUEST` | body is not valid JSON; malformed id in the URL; no file sent |
| 401 | `UNAUTHORIZED` | missing, expired or forged token |
| 403 | `FORBIDDEN` | logged in but the role or ownership does not allow it |
| 404 | `NOT_FOUND` | missing **or hidden** (drafts of other organizers) |
| 409 | `CONFLICT` | duplicate email or registration, event full, illegal status change |
| 413 | `PAYLOAD_TOO_LARGE` | upload above 2 MB |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | upload is not a real JPEG/PNG/WebP |
| 422 | `VALIDATION_FAILED` | well-formed JSON whose **content** is not acceptable (`errors` lists each field) |
| 429 | `TOO_MANY_REQUESTS` | rate limit |
| 500 | `INTERNAL_SERVER_ERROR` | generic message only; the stack trace stays in the server log |

## 4. One worked example per format

### JSON: create request (what a client sends) and the response (what the API returns)

```json
{
  "title": "AI & Machine Learning Workshop",
  "description": "A hands-on introduction to training your first model. Bring a laptop.",
  "category": "technology",
  "location": "Main Hall, Building A",
  "startsAt": "2028-03-15T11:00:00Z",
  "capacity": 50,
  "ticketPriceSantim": 15000,
  "contactPhone": "0911234567"
}
```

```json
{
  "success": true,
  "data": {
    "id": "3f1c9e4a-6d2b-4a7e-9c55-0b8d2a41f7aa",
    "title": "AI & Machine Learning Workshop",
    "description": "A hands-on introduction to training your first model. Bring a laptop.",
    "category": "technology",
    "location": "Main Hall, Building A",
    "startsAt": "2028-03-15T11:00:00.000Z",
    "capacity": 50,
    "seatsTaken": 0,
    "seatsLeft": 50,
    "ticketPriceSantim": 15000,
    "contactPhone": "+251911234567",
    "status": "draft",
    "organizerId": "22222222-2222-4222-8222-222222222222",
    "hasPoster": false,
    "createdAt": "2027-01-04T09:30:12.481Z",
    "updatedAt": "2027-01-04T09:30:12.481Z"
  }
}
```

Note: `contactPhone` was normalised, `id`/`status`/`organizerId` were set by the server, the id is a string,
the price is an integer, and every timestamp ends in `Z`.

### JSON Schema: the contract

`data-pack/event.schema.json` is the written contract for the create request. A test
(`test/data-pack.spec.ts`) checks that this schema and the real NestJS DTO accept and reject the same payloads.

### XML: how a registrar or bank-style integration would exchange an event

```xml
<?xml version="1.0" encoding="UTF-8"?>
<EventExport xmlns="urn:campus-events-hub:v1"
             xmlns:reg="urn:registrar:v1">
  <Event id="3f1c9e4a-6d2b-4a7e-9c55-0b8d2a41f7aa" status="published">
    <Title>AI &amp; Machine Learning Workshop</Title>
    <StartsAt>2028-03-15T11:00:00Z</StartsAt>
    <Capacity>50</Capacity>
    <TicketPrice currency="ETB">150.00</TicketPrice>
    <ContactPhone>+251911234567</ContactPhone>
    <reg:RoomCode>MH-A</reg:RoomCode>
  </Event>
</EventExport>
```

Translating it to the JSON form above (two XML features have no direct JSON equivalent):

| XML feature | Handling |
|---|---|
| **Attributes** (`id`, `status`, `currency`) | become ordinary JSON fields; `currency` must be `ETB` or the document is rejected |
| **Namespaces** (`reg:RoomCode`) | the prefix is meaningless in JSON: map known namespaces to a nested object or drop the element with a logged warning |
| **Entities** (`&amp;`) | decoded by the XML parser; never decode by hand |
| **Decimal money** (`150.00`) | convert to santim with string arithmetic (`150.00` -> `15000`), never `parseFloat` |

### CSV: bulk import and export

```csv
title,description,category,location,starts_at,capacity,ticket_price_santim,contact_phone
AI & Machine Learning Workshop,A hands-on introduction to training your first model. Bring a laptop.,technology,"Main Hall, Building A",2028-03-15T11:00:00Z,50,15000,+251911234567
"The ""Big"" Debate",Students argue whether AI belongs in the classroom.,academic,Auditorium 2,2028-03-20T14:30:00Z,120,0,
```

Rules: UTF-8 (strip a BOM if present), quote a field that contains a comma, a quote or a newline, double the
quotes inside it, accept CRLF or LF, treat every field as text and convert deliberately. An **empty text field
becomes `null`**; an empty numeric field is an error (see `data-pack/events.json`, `_conversion`).
Excel is a viewer, not a source of truth: it drops the leading zero of `0911234567` and rewrites long numbers.
