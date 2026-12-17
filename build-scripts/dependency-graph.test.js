const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {test} = require('node:test');
const viteConfig = require('../vite.config');
const {
  createDependencyGraph,
  findAffectedEntries,
  getRemovedEntries,
  removeEntryArtifacts,
} = require('./dependency-graph');

// Temporary theme fixtures exercise incremental rebuild selection without touching real build outputs.
function createFixture() {
  const themeDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'starter-kit-watch-test-'));
  const files = {
    themeStyle: 'assets/src/styles/theme.scss',
    themePartial: 'assets/src/styles/layout/_all.scss',
    editorStyle: 'assets/src/styles/editor.scss',
    editorPartial: 'assets/src/styles/utils/_editor.scss',
    blockStyle: 'blocks/One/src/style.scss',
    appScript: 'assets/src/js/app.js',
    appHelper: 'assets/src/js/helpers/theme-helper.js',
    appNestedHelper: 'assets/src/js/helpers/nested.js',
    otherScript: 'blocks/Two/src/index.js',
  };

  const write = (file, contents) => {
    const absolutePath = path.join(themeDirectory, file);
    fs.mkdirSync(path.dirname(absolutePath), {recursive: true});
    fs.writeFileSync(absolutePath, contents);
  };

  write(files.themeStyle, '@import "layout/all";');
  write(files.themePartial, '.theme { color: red; }');
  write(files.editorStyle, '@use "utils/editor";');
  write(files.editorPartial, '$editor-color: blue;');
  write(files.blockStyle, '@import "../../../assets/src/styles/layout/all";');
  write(files.appScript, "import ThemeHelper from './helpers/theme-helper';\n");
  write(files.appHelper, "export {default} from './nested';\n");
  write(files.appNestedHelper, 'export default {};\n');
  write(files.otherScript, 'export default {};\n');

  const entries = [
    ['assets/build/styles/theme', path.join(themeDirectory, files.themeStyle)],
    ['assets/build/styles/editor', path.join(themeDirectory, files.editorStyle)],
    ['blocks/One/build/style', path.join(themeDirectory, files.blockStyle)],
    ['assets/build/js/app', path.join(themeDirectory, files.appScript)],
    ['blocks/Two/build/index', path.join(themeDirectory, files.otherScript)],
  ];

  return {themeDirectory, files, entries, write};
}

test('maps Sass partial changes only to entries that import them', () => {
  const fixture = createFixture();

  try {
    const graph = createDependencyGraph(fixture.themeDirectory, fixture.entries);
    const changedFile = path.join(fixture.themeDirectory, fixture.files.themePartial);
    const affected = findAffectedEntries([changedFile], fixture.entries, [graph]);

    assert.deepEqual([...affected.keys()], [
      'assets/build/styles/theme',
      'blocks/One/build/style',
    ]);
  } finally {
    fs.rmSync(fixture.themeDirectory, {recursive: true, force: true});
  }
});

test('maps imported CSS files to dependent Sass entries', () => {
  const fixture = createFixture();
  const cssFile = 'assets/src/styles/layout/_test.css';
  const nestedCssFile = 'assets/src/styles/layout/nested.css';

  try {
    fixture.write(fixture.files.themeStyle, '@import "layout/test";');
    fixture.write(cssFile, '@import "./nested.css";\n.theme { color: red; }');
    fixture.write(nestedCssFile, '.nested { color: blue; }');

    const graph = createDependencyGraph(fixture.themeDirectory, fixture.entries);
    const directChange = path.join(fixture.themeDirectory, cssFile);
    const nestedChange = path.join(fixture.themeDirectory, nestedCssFile);

    assert.deepEqual(
      [...findAffectedEntries([directChange], fixture.entries, [graph]).keys()],
      ['assets/build/styles/theme'],
    );
    assert.deepEqual(
      [...findAffectedEntries([nestedChange], fixture.entries, [graph]).keys()],
      ['assets/build/styles/theme'],
    );
  } finally {
    fs.rmSync(fixture.themeDirectory, {recursive: true, force: true});
  }
});

test('a change to the theme layout partial only rebuilds the theme stylesheet', () => {
  const themeDirectory = path.resolve(__dirname, '..');
  const entries = Object.entries(viteConfig({mode: 'development'}).build.rolldownOptions.input);
  const graph = createDependencyGraph(themeDirectory, entries);
  const changedFile = path.join(themeDirectory, 'assets/src/styles/layout/_all.scss');
  const affected = findAffectedEntries([changedFile], entries, [graph]);

  assert.deepEqual([...affected.keys()], ['assets/build/styles/theme']);
});

test('maps transitive JavaScript imports and ignores unrelated source types', () => {
  const fixture = createFixture();

  try {
    const graph = createDependencyGraph(fixture.themeDirectory, fixture.entries);
    const changedFile = path.join(fixture.themeDirectory, fixture.files.appNestedHelper);

    assert.deepEqual(
      [...findAffectedEntries([changedFile], fixture.entries, [graph]).keys()],
      ['assets/build/js/app'],
    );
    assert.equal(
      findAffectedEntries([path.join(fixture.themeDirectory, 'README.md')], fixture.entries, [graph]).size,
      0,
    );
  } finally {
    fs.rmSync(fixture.themeDirectory, {recursive: true, force: true});
  }
});

test('matches newly added imports against unresolved paths in the previous graph', () => {
  const fixture = createFixture();

  try {
    fixture.write(fixture.files.appScript, "import './helpers/new-helper';\n");
    const previousGraph = createDependencyGraph(fixture.themeDirectory, fixture.entries);
    const addedFile = path.join(fixture.themeDirectory, 'assets/src/js/helpers/new-helper.js');
    fixture.write('assets/src/js/helpers/new-helper.js', 'export default {};\n');
    const currentGraph = createDependencyGraph(fixture.themeDirectory, fixture.entries);

    assert.deepEqual(
      [...findAffectedEntries([addedFile], fixture.entries, [previousGraph, currentGraph]).keys()],
      ['assets/build/js/app'],
    );
  } finally {
    fs.rmSync(fixture.themeDirectory, {recursive: true, force: true});
  }
});

test('removes artifacts and source maps for entries no longer discovered', () => {
  const fixture = createFixture();
  const removedEntry = fixture.entries[0];
  const output = path.join(fixture.themeDirectory, `${removedEntry[0]}.css`);
  const sourceMap = `${output}.map`;
  const remainingOutput = path.join(fixture.themeDirectory, `${fixture.entries[1][0]}.css`);

  try {
    for (const file of [output, sourceMap, remainingOutput]) {
      fs.mkdirSync(path.dirname(file), {recursive: true});
      fs.writeFileSync(file, 'artifact');
    }

    const currentEntries = fixture.entries.slice(1);
    const removedEntries = getRemovedEntries(fixture.entries, currentEntries);
    removeEntryArtifacts(fixture.themeDirectory, removedEntries);

    assert.equal(fs.existsSync(output), false);
    assert.equal(fs.existsSync(sourceMap), false);
    assert.equal(fs.existsSync(remainingOutput), true);
  } finally {
    fs.rmSync(fixture.themeDirectory, {recursive: true, force: true});
  }
});