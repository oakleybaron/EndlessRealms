// Lints the JavaScript modules (TypeScript files are checked by tsc). Catches undefined names and missing imports.
import globals from 'globals';
export default [{
  files: ['src/**/*.js'],
  languageOptions: {ecmaVersion: 2022, sourceType: 'module', globals: {...globals.browser}},
  rules: {'no-undef': 'error', 'no-unused-vars': ['warn', {args: 'none', caughtErrors: 'none'}], 'no-const-assign': 'error', 'no-dupe-keys': 'error', 'no-redeclare': 'error'},
}];
