import { defineConfig } from 'tsup';

// Dual CJS (.js) + ESM (.mjs) build. With `emitDecoratorMetadata` enabled in tsconfig and
// @swc/core installed, tsup transpiles with swc so NestJS DI keeps its decorator metadata
// (plain esbuild would drop it). `messaging` is a separate entry so that only services using
// RabbitMQ load its client.
export default defineConfig({
  entry: { index: 'src/index.ts', 'messaging/index': 'src/messaging/index.ts' },
  format: ['cjs', 'esm'],
  dts: true,
  clean: true,
  sourcemap: true,
  target: 'es2023',
  external: [/^@nestjs\//, 'reflect-metadata', 'rxjs', '@echo-lingo/contracts'],
});
