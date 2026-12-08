import js from '@eslint/js';
import react from '@eslint-react/eslint-plugin';
import { defineConfig, globalIgnores } from 'eslint/config';
import prettier from 'eslint-config-prettier/flat';
import node from 'eslint-plugin-n';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig(
  globalIgnores(['dist/**', 'data/**', '.idea/**']),
  {
    files: ['**/*.mjs'],
    extends: [js.configs.recommended],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['**/*.{ts,tsx}'],
    extends: [js.configs.recommended, tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
      ],
    },
  },
  {
    files: ['client/**/*.{ts,tsx}'],
    extends: [
      react.configs['recommended-type-checked'],
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ['server/**/*.ts', 'vite.config.ts', 'vitest.config.ts', 'eslint.config.mjs'],
    extends: [node.configs['flat/recommended-module']],
    languageOptions: { globals: globals.node },
    settings: {
      node: {
        version: '>=24.0.0',
        resolvePaths: [import.meta.dirname],
        tryExtensions: ['.ts', '.tsx', '.js', '.json'],
      },
    },
    rules: {
      // This application intentionally uses Node's built-in experimental SQLite API.
      'n/no-unsupported-features/node-builtins': ['error', { ignores: ['sqlite'] }],
    },
  },
  {
    files: [
      'server/tests/**/*.ts',
      'client/tests/**/*.{ts,tsx}',
      'vite.config.ts',
      'vitest.config.ts',
      'eslint.config.mjs',
      'server/index.ts',
    ],
    rules: {
      // These files legitimately load development dependencies (including Vite middleware).
      'n/no-unpublished-import': 'off',
    },
  },
  {
    // Globals stay those of client/**: a node:test file here imports `node:process` explicitly.
    files: ['client/tests/**/*.{ts,tsx}'],
    rules: {
      // Test helpers and fixtures are not components, so Fast Refresh does not apply.
      'react-refresh/only-export-components': 'off',
    },
  },
  {
    files: ['server/index.ts'],
    rules: {
      // Only the process entry point may terminate after graceful shutdown or its timeout.
      'n/no-process-exit': 'off',
    },
  },
  {
    files: ['server/**/*.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'CallExpression[callee.type="MemberExpression"][callee.property.name=/^(prepare|exec)$/] > TemplateLiteral.arguments[expressions.length>0]',
          message: 'Не подставляйте значения в SQL. Используйте параметры подготовленного запроса.',
        },
        {
          selector:
            'CallExpression[callee.type="MemberExpression"][callee.property.name=/^(prepare|exec)$/] > BinaryExpression.arguments[operator="+"]',
          message: 'Не собирайте SQL конкатенацией. Используйте параметры подготовленного запроса.',
        },
      ],
    },
  },
  // Keep last: formatting belongs to Prettier, without conflicting lint rules.
  prettier,
);
