// Integration tests against a real, migrated conversation_db (needs CONVERSATION_DB_TEST_URL): `npm run test:int`
// at the repo root makes one, CI uses its own.
// `npm run test:int` starts Jest with --experimental-vm-modules: the Prisma 7 client loads its
// query compiler with a dynamic import(), which Jest's CommonJS sandbox only allows with it.

// The tests leave rows behind, so they refuse the database of the app (a CI one is thrown away).
const url = process.env['CONVERSATION_DB_TEST_URL'];
if (url && !process.env['CI'] && !new URL(url).pathname.endsWith('_test')) {
  throw new Error(
    'CONVERSATION_DB_TEST_URL must name a *_test database: run "npm run test:int" at the repo root',
  );
}

/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'node',
  rootDir: '.',
  testRegex: '.*\\.int-spec\\.ts$',
  transform: { '^.+\\.ts$': ['ts-jest', { tsconfig: 'tsconfig.json' }] },
  // The generated Prisma client imports its siblings as `./x.js` (NodeNext style).
  moduleNameMapper: { '^(\\.{1,2}/.*)\\.js$': '$1' },
  moduleFileExtensions: ['ts', 'js', 'json'],
  testTimeout: 30_000,
};
