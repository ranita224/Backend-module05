import 'dotenv/config'; // lets a developer's .env provide TEST_DATABASE_URL
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Test-only values. Real secrets live in .env, which is git-ignored.
process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET =
  'test-access-secret-0123456789-abcdefghijklmnop';
process.env.JWT_REFRESH_SECRET =
  'test-refresh-secret-9876543210-ponmlkjihgfedcba';
process.env.BCRYPT_ROUNDS = '4'; // fast hashing in tests only
process.env.THROTTLE_LIMIT = '100000';
process.env.AUTH_THROTTLE_LIMIT = '100000';
process.env.AI_THROTTLE_LIMIT = '100000';
process.env.SEED_DEMO_DATA = 'true';
process.env.SEED_PASSWORD = 'TestPass123';
process.env.AI_MODE = 'mock';
process.env.SWAGGER_ENABLED = 'false';
process.env.CORS_ORIGINS = 'http://allowed.example';
process.env.UPLOAD_DIR = join(tmpdir(), `campus-hub-test-${process.pid}`);

// Tests run against their OWN database (it is wiped before every test file). Never point this at real data.
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  'postgres://postgres:postgres@localhost:5432/campus_events_test';
