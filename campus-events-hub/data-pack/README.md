# Day 76 data pack: Campus Events Hub

The seven hand-written files for the in-class exercise, adapted from "Addis Eats orders" to **events**
(the domain of this API). Run `npm test` to prove they hold together (`test/data-pack.spec.ts`).

| File | What it is |
|---|---|
| `event.json` | one complete `CreateEventRequest` using every canonical form (santim, `Z` timestamp, `+251` phone) |
| `event.schema.json` | the JSON Schema (draft 2020-12) that accepts it and closes the door on extra properties |
| `bad-1.json`, `bad-2.json`, `bad-3.json` | three payloads, each breaking **exactly one** rule |
| `events.csv` | seven rows: a comma, a quote, a newline, Amharic text, empty fields, CRLF line endings |
| `events.json` | the deliberate conversion of the CSV, with `_conversion` saying what an empty field became |

## Predictions for the bad payloads (written before running them)

| File | What is wrong | Predicted validator error |
|---|---|---|
| `bad-1.json` | `contactPhone` is `"0911-234-567"` (hyphens) | `/contactPhone` must match pattern `^(?:\+251\|0)9\d{8}$` |
| `bad-2.json` | `ticketPriceSantim` is `150.75` (birr with decimals instead of integer santim) | `/ticketPriceSantim` must be integer |
| `bad-3.json` | the client sent `"status": "published"` (a server-owned field) | root must NOT have additional property `status` |

The real API answers the same payloads with **422** and one entry per fault, for example
`{ "pointer": "/status", "rule": "whitelistValidation", "message": "property status should not exist" }`.

## How to check by hand

Paste `event.schema.json` and each payload into https://www.jsonschemavalidator.net, or run:

```bash
npm test -- data-pack
```

## What the empty CSV field became, and why

Empty **text** field -> `null`. CSV cannot express null, only empty; the API rejects `""` for `contactPhone`
and uses `null` for "there is no phone". Empty **numeric** field -> not converted: it is an error and the row
must be fixed, because guessing `0` would silently make an event free.

## Review questions (model answers for this project)

1. **Total stored as `1255.00` in a JSON number: two failures, and what to send?** Binary floats cannot hold
   most decimals exactly (`0.1 + 0.2 != 0.3`), so sums drift and reports stop balancing; and the receiver cannot tell
   birr from santim. Send an integer in santim: `ticketPriceSantim: 125500`.
2. **`""` vs `null` vs absent?** `""`: the organizer typed a blank phone (invalid for a phone). `null`: there is
   deliberately no contact phone. Absent: on create, use the default; on update, leave it unchanged.
3. **Schema passes but the request still breaks something: two faults a schema cannot catch?** Rules that need
   other data: the event is already full; the start date is in the past; the user does not own the event; a duplicate
   registration; the category exists but the organizer is not allowed to publish.
4. **XML to JSON: two features with no JSON equivalent?** Attributes (map them to fields) and namespaces (map or
   drop the prefix). Also decode entities with the parser and convert decimal money to santim with string arithmetic.
5. **CSV opens fine in Excel but the import reads the first header as garbage?** The file starts with a UTF-8
   byte-order mark; the parser reads `\ufefftitle`. Strip the BOM (`bom: true`) when reading.
6. **Where does untrusted input become trusted?** After step 3 of the pipeline: JSON parsed **and** validated against
   the schema (whitelist, types, ranges) **and** normalised. Before that line nothing may be used.
