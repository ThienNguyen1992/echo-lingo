/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'node',
  rootDir: '.',
  // Integration tests (*.int-spec.ts) need RabbitMQ and run with `npm run test:int`.
  testRegex: '.*\\.(spec|e2e-spec)\\.ts$',
  transform: { '^.+\\.ts$': ['ts-jest', { tsconfig: 'tsconfig.json' }] },
  moduleFileExtensions: ['ts', 'js', 'json', 'cjs'],
  // promise-breaker (amqp-connection-manager → @golevelup/nestjs-rabbitmq) is ESM-only and
  // Jest runs CommonJS: the messaging tests use a tiny CommonJS stand-in.
  moduleNameMapper: { '^promise-breaker$': '<rootDir>/test/shims/promise-breaker.cjs' },
  // T114: `npm run test:coverage` fails below 70 % (barrel index files hold no logic).
  collectCoverageFrom: ['src/**/*.ts', '!src/**/index.ts'],
  coverageThreshold: { global: { statements: 70, branches: 70, functions: 70, lines: 70 } },
};
