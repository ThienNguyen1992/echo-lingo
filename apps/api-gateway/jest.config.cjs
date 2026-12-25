/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'node',
  rootDir: '.',
  testRegex: '.*\\.(spec|e2e-spec)\\.ts$',
  transform: { '^.+\\.ts$': ['ts-jest', { tsconfig: 'tsconfig.json' }] },
  moduleNameMapper: { '^promise-breaker$': '<rootDir>/test/shims/promise-breaker.cjs' },
  moduleFileExtensions: ['ts', 'js', 'json', 'cjs'],
};
