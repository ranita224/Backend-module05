import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The whole schema, written as plain SQL so it can be read and explained line by line.
 * Rules that must ALWAYS hold are enforced by Postgres itself (constraints), not only by our code.
 */
export class InitialSchema1766000000000 implements MigrationInterface {
  name = 'InitialSchema1766000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE users (
        id                 uuid         PRIMARY KEY,
        email              varchar(254) NOT NULL UNIQUE,
        full_name          varchar(80)  NOT NULL,
        role               varchar(20)  NOT NULL DEFAULT 'student'
                           CHECK (role IN ('admin', 'organizer', 'student')),
        password_hash      varchar(100) NOT NULL,
        refresh_token_hash varchar(64),
        created_at         timestamptz  NOT NULL DEFAULT now()
      )`);

    await queryRunner.query(`
      CREATE TABLE events (
        id           uuid          PRIMARY KEY,
        title        varchar(120)  NOT NULL,
        description  varchar(2000) NOT NULL,
        category     varchar(20)   NOT NULL
                     CHECK (category IN ('technology','sports','arts','career','social','academic')),
        location     varchar(120)  NOT NULL,
        starts_at    timestamptz   NOT NULL,
        capacity     integer       NOT NULL CHECK (capacity > 0),
        seats_taken  integer       NOT NULL DEFAULT 0,
        ticket_price_santim integer    NOT NULL DEFAULT 0 CHECK (ticket_price_santim >= 0),
        contact_phone varchar(13),
        status       varchar(20)   NOT NULL DEFAULT 'draft'
                     CHECK (status IN ('draft', 'published', 'cancelled')),
        organizer_id uuid          NOT NULL REFERENCES users(id),
        has_poster   boolean       NOT NULL DEFAULT false,
        created_at   timestamptz   NOT NULL DEFAULT now(),
        updated_at   timestamptz   NOT NULL DEFAULT now(),
        CONSTRAINT seats_within_capacity CHECK (seats_taken >= 0 AND seats_taken <= capacity),
        CONSTRAINT contact_phone_canonical CHECK (contact_phone IS NULL OR contact_phone ~ '^\\+2519[0-9]{8}$')
      )`);
    await queryRunner.query(
      `CREATE INDEX idx_events_status_starts_at ON events (status, starts_at)`,
    );
    await queryRunner.query(
      `CREATE INDEX idx_events_organizer ON events (organizer_id)`,
    );

    await queryRunner.query(`
      CREATE TABLE registrations (
        id         uuid        PRIMARY KEY,
        event_id   uuid        NOT NULL REFERENCES events(id) ON DELETE CASCADE,
        user_id    uuid        NOT NULL REFERENCES users(id)  ON DELETE CASCADE,
        created_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT uq_registration_event_user UNIQUE (event_id, user_id)
      )`);
    await queryRunner.query(
      `CREATE INDEX idx_registrations_user ON registrations (user_id)`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE registrations`);
    await queryRunner.query(`DROP TABLE events`);
    await queryRunner.query(`DROP TABLE users`);
  }
}
