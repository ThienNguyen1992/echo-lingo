/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'node',
  rootDir: '.',
  testRegex: '.*\\.(spec|e2e-spec)\\.ts$',
  transform: { '^.+\\.ts$': ['ts-jest', { tsconfig: 'tsconfig.json' }] },
  // The generated Prisma client imports its siblings as `./x.js` (NodeNext style).
  // promise-breaker (amqp-connection-manager → @golevelup/nestjs-rabbitmq) is ESM-only and Jest
  // runs CommonJS: a tiny CommonJS stand-in (copied from nest-common).
  moduleNameMapper: {
    '^(\\.{1,2}/.*)\\.js$': '$1',
    '^promise-breaker$': '<rootDir>/test/shims/promise-breaker.cjs',
  },
  moduleFileExtensions: ['ts', 'js', 'json', 'cjs'],
  // T081, T098 (constitution VI): `npm run test:coverage` fails below 70 % on the domain and service
  // layers. Persistence adapters are covered by `test:int` on PostgreSQL instead; Nest modules
  // are wiring only.
  collectCoverageFrom: [
    'src/{sessions,turns,modes,prompts,llm,speech,recordings,topics,vocabulary,corrections,tools,videos,images,memory}/**/*.ts',
    '!src/**/*.module.ts',
    // The MinIO adapter runs against a real server in test:int (minio-recording.int-spec.ts).
    '!src/recordings/minio-recording.storage.ts',
    // The pgvector adapter runs against a real database in test:int (memory.repository.int-spec.ts).
    '!src/memory/memory.repository.ts',
    '!src/**/index.ts',
  ],
  // T061 (feature 012): the correction analyser and policies are held to 70 % on their own, so the
  // global figure cannot hide a gap there.
  coverageThreshold: {
    global: { statements: 70, branches: 70, functions: 70, lines: 70 },
    './src/corrections/': { statements: 70, branches: 70, functions: 70, lines: 70 },
    // T056 (feature 006): the video tools and the video finder are held to 70 % on their own too.
    './src/tools/': { statements: 70, branches: 70, functions: 70, lines: 70 },
    './src/videos/': { statements: 70, branches: 70, functions: 70, lines: 70 },
    // T079 (feature 007): the image services, steps and validators are held to 70 % on their own too.
    './src/images/': { statements: 70, branches: 70, functions: 70, lines: 70 },
    // T041 (feature 016): the memory services, worker and extractor are held to 70 % on their own too.
    './src/memory/': { statements: 70, branches: 70, functions: 70, lines: 70 },
  },
};
