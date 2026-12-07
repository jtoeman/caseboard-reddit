import { defineConfig } from 'eslint/config';
import globals from 'globals';
import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default defineConfig([
  tseslint.configs.recommended,
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['src/server/**/*.ts'],
    languageOptions: {
      ecmaVersion: 2023,
      globals: globals.node,
      parserOptions: { project: ['./tools/tsconfig.server.json'], tsconfigRootDir: import.meta.dirname },
    },
  },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['src/shared/**/*.ts'],
    languageOptions: {
      ecmaVersion: 2023,
      globals: globals.browser,
      parserOptions: { project: ['./tools/tsconfig.shared.json'], tsconfigRootDir: import.meta.dirname },
    },
  },
  {
    extends: [js.configs.recommended],
    files: ['src/client/**/*.js'],
    languageOptions: { ecmaVersion: 2023, sourceType: 'module', globals: globals.browser },
  },
  {
    files: ['src/server/**/*.ts', 'src/shared/**/*.ts'],
    rules: {
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-unused-vars': ['off'],
      'no-unused-vars': ['off'],
    },
  },
  {
    files: ['src/client/**/*.js'],
    rules: { 'no-unused-vars': ['off'] },
  },
  { ignores: ['**/node_modules/**', '**/dist/**', 'eslint.config.js', '**/vite.config.ts'] },
]);
