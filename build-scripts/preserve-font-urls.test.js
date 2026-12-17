const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {test} = require('node:test');
const {preserveFontUrlsPlugin} = require('./preserve-font-urls');

test('preserves stable URLs for any theme font and removes emitted copies', (context) => {
  const themeDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'starter-kit-fonts-test-'));
  const outputDirectory = path.join(themeDirectory, 'assets/build/styles');
  const fontFiles = [
    'assets/fonts/inter/inter-variable.woff2',
    'assets/fonts/acme/acme-icons.woff',
  ];

  for (const file of fontFiles) {
    const absolutePath = path.join(themeDirectory, file);
    fs.mkdirSync(path.dirname(absolutePath), {recursive: true});
    fs.writeFileSync(absolutePath, 'font');
  }

  context.after(() => fs.rmSync(themeDirectory, {recursive: true, force: true}));

  const bundle = {
    'theme.css': {
      type: 'asset',
      fileName: 'theme.css',
      source: [
        '@font-face { src: url("./inter-variable.woff2") format("woff2"); }',
        '@font-face { src: url(./acme-icons.woff) format("woff"); }',
        '.external { src: url("https://cdn.example.test/external.woff2"); }',
      ].join('\n'),
    },
    'inter-variable.woff2': {type: 'asset', fileName: 'inter-variable.woff2', source: 'inter font'},
    'acme-icons.woff': {type: 'asset', fileName: 'acme-icons.woff', source: 'icon font'},
    'logo.svg': {type: 'asset', fileName: 'logo.svg', source: 'image'},
  };

  preserveFontUrlsPlugin(themeDirectory, outputDirectory).generateBundle({}, bundle);

  assert.match(bundle['theme.css'].source, /url\("\.\.\/\.\.\/fonts\/inter\/inter-variable\.woff2"\)/);
  assert.match(bundle['theme.css'].source, /url\(\.\.\/\.\.\/fonts\/acme\/acme-icons\.woff\)/);
  assert.match(bundle['theme.css'].source, /url\("https:\/\/cdn\.example\.test\/external\.woff2"\)/);
  assert.equal(bundle['inter-variable.woff2'], undefined);
  assert.equal(bundle['acme-icons.woff'], undefined);
  assert.ok(bundle['logo.svg']);
});