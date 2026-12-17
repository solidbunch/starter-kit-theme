const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {test} = require('node:test');
const {cleanBuildArtifacts} = require('./clean-build');

// Verify stale web assets are removed without deleting fonts or excluded dependency directories.
test('cleans generated development files and preserves exclusions', () => {
  const themeDirectory = fs.mkdtempSync(path.join(__dirname, 'clean-build-test-'));
  const files = [
    'assets/build/stale.css',
    'assets/build/stale.js',
    'assets/build/stale.map',
    'assets/build/stale.txt',
    'blocks/Faq/build/stale.css',
    'assets/build/keep.woff2',
    'vendor/build/keep.css',
    'vendor-custom/build/keep.js',
    'node_modules/build/keep.map',
  ];

  try {
    for (const file of files) {
      const filePath = path.join(themeDirectory, file);
      fs.mkdirSync(path.dirname(filePath), {recursive: true});
      fs.writeFileSync(filePath, 'test');
    }

    cleanBuildArtifacts(themeDirectory);

    for (const file of files.slice(0, 5)) {
      assert.equal(fs.existsSync(path.join(themeDirectory, file)), false, `${file} should be removed`);
    }

    for (const file of files.slice(5)) {
      assert.equal(fs.existsSync(path.join(themeDirectory, file)), true, `${file} should be preserved`);
    }
  } finally {
    fs.rmSync(themeDirectory, {recursive: true, force: true});
  }
});