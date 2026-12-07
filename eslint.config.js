// Lint rules: TypeScript strict, Vue recommended, and size limits that keep functions short and readable.
const js = require('@eslint/js')
const tseslint = require('typescript-eslint')
const vue = require('eslint-plugin-vue')
const prettier = require('eslint-config-prettier')
const globals = require('globals')

/** Clean-code guard rails: a function does one thing, a file holds one concern. */
const cleanCode = {
  'max-lines-per-function': ['error', { max: 60, skipBlankLines: true, skipComments: true }],
  'max-lines': ['error', { max: 400, skipBlankLines: true, skipComments: true }],
  complexity: ['error', 12],
  'max-depth': ['error', 3],
  'max-params': ['error', 4],
  'max-nested-callbacks': ['error', 3],
  'no-nested-ternary': 'error',
  eqeqeq: ['error', 'always', { null: 'ignore' }],
  'prefer-const': 'error',
  'no-var': 'error',
}

module.exports = tseslint.config(
  {
    ignores: [
      'out/**',
      'dist/**',
      'node_modules/**',
      'build/**',
      // Supabase Edge Function (Deno runtime), checked with the backend's own tooling
      'backend/**',
      'site/**',
      'tools/**',
      'test-results/**',
      'playwright-report/**',
      'test/**/*.cjs',
      'eslint.config.js',
    ],
  },
  js.configs.recommended,
  { languageOptions: { globals: { ...globals.node, ...globals.browser, __MAS__: 'readonly' } } },
  ...tseslint.configs.strict,
  ...vue.configs['flat/recommended'],
  {
    files: ['**/*.vue'],
    languageOptions: { parserOptions: { parser: tseslint.parser, extraFileExtensions: ['.vue'] } },
  },
  {
    files: ['**/*.ts', '**/*.vue'],
    rules: {
      ...cleanCode,
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
  {
    // scenarios and fixtures read better as one story per test
    files: ['test/**/*.ts', '**/*.spec.ts', '**/*.test.ts'],
    rules: { 'max-lines-per-function': 'off', 'max-nested-callbacks': 'off', 'max-lines': 'off' },
  },
  {
    // the specs ported from the node test scripts check loose data (kubectl JSON, ps output…)
    files: ['test/unit/shared/**/*.ts', 'test/unit/main/**/*.ts', 'test/integration/**/*.ts'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-non-null-assertion': 'off',
      'max-params': 'off',
      complexity: 'off',
      'max-depth': 'off',
      'no-nested-ternary': 'off',
      // their state is declared the JavaScript way: one `let` for values the scenario changes and some it does not
      'prefer-const': 'off',
      // the storage scenarios drive fake servers (S3, Azure, WebDAV, drives, proxies) written as loose JavaScript
      '@typescript-eslint/ban-ts-comment': ['error', { 'ts-nocheck': 'allow-with-description' }],
    },
  },
  prettier,
)
