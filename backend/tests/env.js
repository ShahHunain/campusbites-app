process.env.NODE_ENV = 'test';
process.env.RATE_LIMIT_ENABLED = 'false';
process.env.BCRYPT_ROUNDS = '4';
process.env.LOG_LEVEL = 'silent';

const url = process.env.TEST_DATABASE_URL
  || process.env.DATABASE_URL
  || 'postgres://campusbites:campusbites@localhost:5432/campusbites_test';

// Safety net: tests wipe tables, so only ever run them against a database with "test" in its name
if (!/test/i.test(url)) {
  throw new Error('Refusing to run tests: DATABASE_URL must point to a database with "test" in its name');
}
process.env.DATABASE_URL = url;
