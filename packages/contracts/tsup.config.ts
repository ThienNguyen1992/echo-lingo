import { defineConfig } from 'tsup';

// Dual ESM + CJS build: Vitest/ESM consumers use `import`, NestJS + Jest (CommonJS) use `require`.
export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm', 'cjs'],
  dts: true,
  clean: true,
  sourcemap: true,
  target: 'es2023',
});
