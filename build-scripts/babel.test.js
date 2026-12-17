const assert = require('node:assert/strict');
const path = require('node:path');
const babel = require('@babel/core');
const {test} = require('node:test');
const {transformWithOxc} = require('vite');
const viteConfig = require('../vite.config');

// Ensure JSX/modern-syntax transforms use the same preset and browser target as production builds.
test('transpiles modern JavaScript syntax to the configured browser target', async () => {
  const source = 'const label = customLabel ?? defaultLabel;';
  const filename = path.resolve(__dirname, '../assets/src/js/babel-test.js');
  babel.transformSync(source, {filename});
  const config = viteConfig({mode: 'production'});
  const {code} = await transformWithOxc(source, filename, {
    ...config.oxc,
    target: config.build.target,
    lang: 'js',
  });

  assert.doesNotMatch(code, /\?\?/);
  assert.equal(config.build.target, 'es2015');
  assert.ok(config.plugins.some((plugin) => plugin.name === 'babel'));
});