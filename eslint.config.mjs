// Shared ESLint flat config for every TypeScript package in the monorepo (research R10, T005).
// `complexity` and `max-lines-per-function` act as code-smell detectors that feed the
// refactoring log (constitution Principle IV).
import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import importX from 'eslint-plugin-import-x';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      // Flat config does not read .gitignore: keep Python envs out (site-packages ship JS files).
      '**/.venv/**',
      '**/venv/**',
      '**/__pycache__/**',
      '**/dist/**',
      '**/build/**',
      '**/.next/**',
      '**/coverage/**',
      '**/*.min.js',
      '**/generated/**',
      'packages/contracts/schemas/**',
      'playwright-report/**',
      'test-results/**',
      '.specify/**',
      '.claude/**',
      'specs/**',
      'tasks/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    // Node globals (process, console, URL...) for .js/.mjs scripts; TS files get them from @types/node.
    languageOptions: { globals: { ...globals.node } },
  },
  {
    files: ['**/*.ts', '**/*.tsx', '**/*.mts', '**/*.cts'],
    languageOptions: {
      // Tell consistent-type-imports that NestJS DI relies on decorator metadata, so it never
      // turns constructor-injected classes into `import type` (that would break DI at runtime).
      parserOptions: { emitDecoratorMetadata: true, experimentalDecorators: true },
    },
  },
  {
    plugins: { 'import-x': importX },
    rules: {
      complexity: ['error', 10],
      'max-lines-per-function': ['warn', { max: 60, skipBlankLines: true, skipComments: true }],
      'no-console': ['error', { allow: ['warn', 'error'] }],
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      // NestJS modules are decorated classes with no members (`@Module({...}) class X {}`).
      '@typescript-eslint/no-extraneous-class': ['error', { allowWithDecorator: true }],
      'import-x/order': [
        'error',
        {
          groups: ['builtin', 'external', 'internal', 'parent', 'sibling', 'index'],
          pathGroups: [{ pattern: '@echo-lingo/**', group: 'internal' }],
          'newlines-between': 'always',
          alphabetize: { order: 'asc', caseInsensitive: true },
        },
      ],
      'import-x/no-duplicates': 'error',
    },
  },
  {
    files: ['**/*.spec.ts', '**/*.test.ts', '**/*.e2e-spec.ts', '**/*.int-spec.ts'],
    rules: { 'max-lines-per-function': 'off' },
  },
  {
    files: ['**/*.mjs', '**/scripts/**'],
    rules: { 'no-console': 'off' },
  },
  prettier,
);
