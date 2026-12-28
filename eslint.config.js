const js = require('@eslint/js');
const globals = require('globals');
module.exports = [
  { ignores: ['**/node_modules/**', '**/dist/**', 'apps/web/**', 'apps/mobile/**', '**/coverage/**'] },
  js.configs.recommended,
  {
    files: ['**/*.js'],
    languageOptions: { ecmaVersion: 2023, sourceType: 'commonjs', globals: { ...globals.node, ...globals.jest } },
    rules: { 'no-unused-vars': ['error', { argsIgnorePattern: '^_' }] },
  },
];
