const { execSync } = require('child_process');

// Apply all migrations to the test database once, before any test file runs
module.exports = async () => {
  const url = process.env.TEST_DATABASE_URL
    || process.env.DATABASE_URL
    || 'postgres://campusbites:campusbites@localhost:5432/campusbites_test';
  if (!/test/i.test(url)) throw new Error('Refusing to migrate a database without "test" in its name');
  execSync('npx node-pg-migrate up -m migrations', { stdio: 'inherit', env: { ...process.env, DATABASE_URL: url } });
};
