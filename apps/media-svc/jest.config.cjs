/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'node',
  rootDir: '.',
  testRegex: '.*\\.(spec|e2e-spec)\\.ts$',
  transform: { '^.+\\.ts$': ['ts-jest', { tsconfig: 'tsconfig.json' }] },
  moduleFileExtensions: ['ts', 'js', 'json'],
  // T056 (feature 006), T079 (feature 007): `npm run test:coverage` fails below 70 % on videos and images.
  // The Nest module is wiring only.
  collectCoverageFrom: ['src/{videos,images}/**/*.ts', '!src/**/*.module.ts'],
  coverageThreshold: {
    global: { statements: 70, branches: 70, functions: 70, lines: 70 },
    './src/images/': { statements: 70, branches: 70, functions: 70, lines: 70 },
  },
};
