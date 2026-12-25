// Integration tests against a real, migrated conversation_db (needs CONVERSATION_DB_TEST_URL); run by CI.
// `npm run test:int` starts Jest with --experimental-vm-modules: the Prisma 7 client loads its
// query compiler with a dynamic import(), which Jest's CommonJS sandbox only allows with it.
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
