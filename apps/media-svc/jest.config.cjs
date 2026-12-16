/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'node',
  rootDir: '.',
  testRegex: '.*\\.(spec|e2e-spec)\\.ts$',
  transform: { '^.+\\.ts$': ['ts-jest', { tsconfig: 'tsconfig.json' }] },
  moduleFileExtensions: ['ts', 'js', 'json'],
  // T056 (feature 006, constitution VI): `npm run test:coverage` fails below 70 % on the video code.
  // The Nest module is wiring only.
  collectCoverageFrom: ['src/videos/**/*.ts', '!src/**/*.module.ts'],
  coverageThreshold: {
    global: { statements: 70, branches: 70, functions: 70, lines: 70 },
  },
};
