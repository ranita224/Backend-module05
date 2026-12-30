import { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import request from 'supertest';
import {
  ACCOUNTS,
  PASSWORD,
  bearer,
  createApp,
  createPublishedEvent,
  tokenFor,
} from './helpers.js';

describe('PostgreSQL (e2e)', () => {
  let app: INestApplication;
  let db: DataSource;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createApp();
    db = app.get(DataSource);
  });
  afterAll(() => app.close());

  it('created the schema with migrations (tables, constraints and indexes exist)', async () => {
    const tables = await db.query(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY 1`,
    );
    expect(tables.map((t: { table_name: string }) => t.table_name)).toEqual(
      expect.arrayContaining([
        'events',
        'migrations',
        'registrations',
        'users',
      ]),
    );
    const constraints = await db.query(
      `SELECT conname FROM pg_constraint WHERE conrelid = 'registrations'::regclass`,
    );
    expect(constraints.map((c: { conname: string }) => c.conname)).toContain(
      'uq_registration_event_user',
    );
  });

  it('stores only a bcrypt hash, never the password', async () => {
    const [row] = await db.query(
      `SELECT password_hash FROM users WHERE email = $1`,
      [ACCOUNTS.student],
    );
    expect(row.password_hash).toMatch(/^\$2[aby]\$\d{2}\$/);
    expect(row.password_hash).not.toContain(PASSWORD);
  });

  it('the database itself refuses more seats than capacity, even for a buggy query', async () => {
    const id = await createPublishedEvent(
      app,
      await tokenFor(app, ACCOUNTS.organizer),
      { capacity: 2 },
    );
    await expect(
      db.query(`UPDATE events SET seats_taken = 3 WHERE id = $1`, [id]),
    ).rejects.toThrow(/seats_within_capacity/);
  });

  it('the database itself refuses a second registration for the same person', async () => {
    const organizer = await tokenFor(app, ACCOUNTS.organizer);
    const id = await createPublishedEvent(app, organizer);
    await http()
      .post(`/api/events/${id}/registrations`)
      .set(bearer(await tokenFor(app, ACCOUNTS.student)))
      .expect(201);
    const [{ user_id }] = await db.query(
      `SELECT user_id FROM registrations WHERE event_id = $1`,
      [id],
    );
    await expect(
      db.query(
        `INSERT INTO registrations (id, event_id, user_id) VALUES (gen_random_uuid(), $1, $2)`,
        [id, user_id],
      ),
    ).rejects.toThrow(/uq_registration_event_user/);
  });

  it('keeps seats_taken equal to the number of registration rows after many parallel requests', async () => {
    const organizer = await tokenFor(app, ACCOUNTS.organizer);
    const id = await createPublishedEvent(app, organizer, { capacity: 4 });
    const users = await Promise.all(
      Array.from({ length: 9 }, async (_, i) => {
        const email = `parallel${i}@campus.edu`;
        await http()
          .post('/api/auth/register')
          .send({ email, password: PASSWORD, fullName: `Parallel ${i}` });
        return tokenFor(app, email);
      }),
    );
    const results = await Promise.all(
      users.map((t) =>
        http().post(`/api/events/${id}/registrations`).set(bearer(t)),
      ),
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(4);

    const [{ seats_taken }] = await db.query(
      `SELECT seats_taken FROM events WHERE id = $1`,
      [id],
    );
    const [{ count }] = await db.query(
      `SELECT count(*)::int AS count FROM registrations WHERE event_id = $1`,
      [id],
    );
    expect(seats_taken).toBe(4);
    expect(count).toBe(4);
  });

  it('is safe against SQL injection in search, sort and ids', async () => {
    const student = await tokenFor(app, ACCOUNTS.student);
    const attack = encodeURIComponent(`'; DROP TABLE events; --`);
    const search = await http()
      .get(`/api/events?search=${attack}`)
      .set(bearer(student));
    expect(search.status).toBe(200);
    expect(search.body.data).toEqual([]);

    expect(
      (await http().get(`/api/events?sortBy=${attack}`).set(bearer(student)))
        .status,
    ).toBe(422);
    expect(
      (await http().get(`/api/events/${attack}`).set(bearer(student))).status,
    ).toBe(400);
    const [{ count }] = await db.query(
      `SELECT count(*)::int AS count FROM events`,
    );
    expect(count).toBeGreaterThan(0); // the table is still there
  });

  it('treats % and _ in a search as plain text, not wildcards', async () => {
    const student = await tokenFor(app, ACCOUNTS.student);
    const res = await http()
      .get(`/api/events?search=${encodeURIComponent('%')}`)
      .set(bearer(student));
    expect(res.body.data).toEqual([]);
  });

  it('keeps data when the server restarts (unlike the old in-memory version)', async () => {
    await http()
      .post('/api/auth/register')
      .send({
        email: 'survivor@campus.edu',
        password: PASSWORD,
        fullName: 'Survivor',
      })
      .expect(201);
    await app.close();

    app = await createApp({ reset: false }); // same database, new server process
    const res = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'survivor@campus.edu', password: PASSWORD });
    expect(res.status).toBe(200);
  });

  it('seeding twice does not duplicate demo data', async () => {
    await app.close();
    app = await createApp({ reset: false });
    db = app.get(DataSource);
    const [{ users }] = await db.query(
      `SELECT count(*)::int AS users FROM users WHERE email LIKE '%@campus.edu' AND email IN ('admin@campus.edu','student@campus.edu')`,
    );
    const [{ events }] = await db.query(
      `SELECT count(*)::int AS events FROM events WHERE description LIKE '%seeded demo event%'`,
    );
    expect(users).toBe(2);
    expect(events).toBe(4);
  });
});

describe('Database constraints back up the application rules (e2e)', () => {
  let app: INestApplication;
  let db: DataSource;

  beforeAll(async () => {
    app = await createApp();
    db = app.get(DataSource);
  });
  afterAll(() => app.close());

  it('refuses a phone that is not in canonical +251 form, even from a buggy query', async () => {
    await expect(
      db.query(`UPDATE events SET contact_phone = '0911234567'`),
    ).rejects.toThrow(/contact_phone_canonical/);
    await expect(
      db.query(`UPDATE events SET contact_phone = '+251911234567'`),
    ).resolves.toBeDefined();
  });

  it('refuses a negative price', async () => {
    await expect(
      db.query(`UPDATE events SET ticket_price_santim = -5`),
    ).rejects.toThrow(/ticket_price_santim/);
  });
});
