const globals = require('globals');
const js = require('@eslint/js');
module.exports = [
  { ignores: ['dist/**', 'node_modules/**', 'app/**', '_site/**'] },
  js.configs.recommended,
  {
    files: ['src/**/*.js', 'site/**/*.js'],
    languageOptions: { ecmaVersion: 2022, sourceType: 'script', globals: { ...globals.browser } },
    rules: { 'no-unused-vars': ['warn', { args: 'none', caughtErrors: 'none' }], 'no-empty': ['error', { allowEmptyCatch: true }] },
  },
  {
    files: ['tools/**/*.js', 'server/**/*.js', 'test/**/*.js', 'eslint.config.js'],
    languageOptions: { ecmaVersion: 2022, sourceType: 'commonjs', globals: { ...globals.node, ...globals.browser, T: 'readonly' } },
    rules: { 'no-unused-vars': ['warn', { args: 'none', caughtErrors: 'none' }], 'no-empty': ['error', { allowEmptyCatch: true }] },
  },
  { files: ['server/sw.js'], languageOptions: { globals: { ...globals.serviceworker } } },
];
