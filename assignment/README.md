# Day 77: Database theory (Campus Events Hub)

Theory day, no SQL written: relational model and keys, normalization, ER diagrams, ACID and CAP, applied to the
`campus-events-hub` project (PostgreSQL schema built on Day 76/78).

| File                  | What it answers                                                           |
| --------------------- | ------------------------------------------------------------------------- |
| `flat-attendance.csv` | the flat, unnormalized sheet for the in-class exercise                    |
| `normalization.md`    | in-class exercise: 3 anomalies, 1NF, 2NF, 3NF, keys, delete rules         |
| `er-diagram.md`       | crow's-foot diagrams (real schema and exercise schema)                    |
| `schema-design.md`    | mini-project: 3NF relation list, keys, integrity, design review checklist |
| `design-notes.md`     | mini-project: a note for every deliberate exception                       |
| `acid-and-cap.md`     | the seat transaction, isolation levels and CAP applied to this project    |
| `review-answers.md`   | the six review questions                                                  |

Verified by `day-76/campus-events-hub/test/schema-design.e2e-spec.ts`, which reads PostgreSQL's catalog (primary keys, delete rules, constraints, isolation level).

Reading: PostgreSQL manual Chapter 5 (Data Definition) and _Designing Data-Intensive Applications_, Chapter 7 (introduction).
