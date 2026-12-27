// Creates the development and test databases if they do not exist yet.
// Usage: npm run db:create   (reads DATABASE_URL and TEST_DATABASE_URL from .env)
import 'dotenv/config';
import pg from 'pg';

const say = (text) => process.stdout.write(`${text}\n`);
const urls = [process.env.DATABASE_URL, process.env.TEST_DATABASE_URL].filter(Boolean);

if (urls.length === 0) {
  say('Set DATABASE_URL (and TEST_DATABASE_URL) in .env first: cp .env.example .env');
  process.exit(1);
}

for (const url of new Set(urls)) {
  const target = new URL(url);
  const name = decodeURIComponent(target.pathname.slice(1));
  if (!/^[A-Za-z0-9_]+$/.test(name)) {
    say(`Skipping "${name}": use letters, numbers and underscores only`);
    continue;
  }

  // Connect to the built-in "postgres" database to create the others.
  const admin = new URL(url);
  admin.pathname = '/postgres';
  const client = new pg.Client({ connectionString: admin.toString() });
  try {
    await client.connect();
    const found = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
    if (found.rowCount > 0) {
      say(`Database "${name}" already exists`);
    } else {
      await client.query(`CREATE DATABASE "${name}"`);
      say(`Created database "${name}"`);
    }
  } catch (error) {
    say(`Could not reach PostgreSQL at ${target.host}: ${error.message}`);
    say('Check that PostgreSQL is running and that the user/password in .env are correct.');
    process.exit(1);
  } finally {
    await client.end().catch(() => undefined);
  }
}
