# ER diagrams (crow's-foot notation)

| Symbol | Reads as |
|---|---|
| `\|\|` | exactly one |
| `o\|` | zero or one |
| `\|{` | one or more |
| `o{` | zero or more |

Read the symbol at the far end of the line, and read every relationship twice, once in each direction.

## 1. The real Campus Events Hub schema (what runs in PostgreSQL)

```mermaid
erDiagram
    users ||--o{ events : "organizes"
    users ||--o{ registrations : "makes"
    events ||--o{ registrations : "receives"

    users {
        uuid id PK
        varchar email UK
        varchar full_name
        varchar role "admin, organizer or student"
        varchar password_hash
        varchar refresh_token_hash "nullable"
        timestamptz created_at
    }
    events {
        uuid id PK
        varchar title
        varchar description
        varchar category
        varchar location
        timestamptz starts_at
        int capacity
        int seats_taken "derived counter"
        int ticket_price_santim
        varchar contact_phone "nullable"
        varchar status
        uuid organizer_id FK
        boolean has_poster
        timestamptz created_at
        timestamptz updated_at
    }
    registrations {
        uuid id PK
        uuid event_id FK
        uuid user_id FK
        timestamptz created_at
    }
```

Read aloud:

- A user organizes zero or more events; an event is organized by exactly one user.
- A user makes zero or more registrations; a registration is made by exactly one user.
- An event receives zero or more registrations; a registration is for exactly one event.
- `users` and `events` are many-to-many; `registrations` resolves it (one seat per person per event: `UNIQUE (event_id, user_id)`).

## 2. The exercise schema (result of normalizing `flat-attendance.csv`)

```mermaid
erDiagram
    users ||--o{ events : "organizes"
    users ||--o{ registrations : "makes"
    events ||--o{ registrations : "receives"
    registrations ||--|{ registration_sessions : "chooses"

    users {
        uuid id PK
        varchar email UK
        varchar full_name
        varchar phone "nullable"
    }
    events {
        uuid id PK
        varchar title
        timestamptz starts_at
        varchar location
        int ticket_price_santim
        uuid organizer_id FK
    }
    registrations {
        uuid id PK
        uuid event_id FK
        uuid user_id FK
        timestamptz registered_at
    }
    registration_sessions {
        uuid registration_id PK
        varchar session_name PK
    }
```

## 3. Hand-drawn version

For the in-class exercise, redraw diagram 2 on paper, photograph it and save it as `er-diagram-photo.jpg` in this folder.
