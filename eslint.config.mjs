import stylistic from '@stylistic/eslint-plugin';
import wordpress from '@wordpress/eslint-plugin';
import globals from 'globals';

export default [
  ...wordpress.configs.recommended,
  {
    ignores: [
      'node_modules/**',
      'vendor/**',
      'assets/libs/**',
      '**/build/**',
    ],
  },
  {
    files: ['**/*.{js,jsx}'],
    languageOptions: {
      ecmaVersion: 2024,
      sourceType: 'module',
      parserOptions: {
        ecmaFeatures: {
          jsx: true,
        },
      },
      globals: {
        ...globals.browser,
        wp: 'readonly',
      },
    },
    plugins: {
      '@stylistic': stylistic,
    },
    rules: {
      '@stylistic/comma-dangle': 'off',
      'no-var': 'error',
      'no-console': 'warn',
      'no-useless-escape': 'off',
      'no-unused-vars': 'warn',
      '@stylistic/semi': ['error', 'always'],
      '@stylistic/indent': ['error', 2, {SwitchCase: 0}],
      '@stylistic/no-tabs': 'error',
      '@stylistic/linebreak-style': ['error', 'unix'],
      '@stylistic/no-multiple-empty-lines': ['error', {max: 1, maxEOF: 1, maxBOF: 0}],
      '@stylistic/space-infix-ops': ['warn', {int32Hint: false}],
      '@stylistic/object-curly-spacing': ['error', 'never'],
      'prefer-const': 'off',
      'prettier/prettier': 'off',
      'jsdoc/require-returns-description': 'off',
      'jsdoc/no-undefined-types': 'off',
      'react-hooks/rules-of-hooks': 'off',
      curly: 'off',
      eqeqeq: 'off',
      '@wordpress/no-global-event-listener': 'off',
    },
  },
  {
    files: ['vite.config.js', 'build-scripts/*.js'],
    languageOptions: {
      sourceType: 'commonjs',
      globals: globals.node,
    },
    rules: {
      'no-console': 'off',
    },
  },
];