const fs = require('node:fs');
const path = require('node:path');
const babel = require('@babel/core');

const JAVASCRIPT_EXTENSIONS = ['.js', '.jsx', '.mjs', '.cjs', '.json'];
const SASS_EXTENSIONS = ['.scss', '.sass'];
const CSS_EXTENSION = '.css';

// Keep graph traversal local to the theme and out of installed dependencies.
function isInsideTheme(themeDirectory, file) {
  const relativePath = path.relative(themeDirectory, file);

  return relativePath !== ''
    && !relativePath.startsWith(`..${path.sep}`)
    && relativePath !== '..'
    && !path.isAbsolute(relativePath)
    && !relativePath.split(path.sep).includes('node_modules');
}

function existingCandidates(candidates) {
  // Prefer the first existing resolution; retain unresolved paths so later add events can match them.
  const existing = candidates.find((candidate) => {
    try {
      return fs.statSync(candidate).isFile();
    } catch {
      return false;
    }
  });

  return existing ? [existing] : candidates;
}

function resolveJavaScriptCandidates(importer, specifier, themeDirectory) {
  // Only local relative imports participate in the watch graph; package imports are external inputs.
  if (!specifier.startsWith('.')) {
    return [];
  }

  const basePath = path.resolve(path.dirname(importer), specifier);
  const extension = path.extname(basePath);
  let candidates;

  if (extension) {
    candidates = [basePath];
  } else {
    candidates = [
      ...JAVASCRIPT_EXTENSIONS.slice(0, -1).map((suffix) => `${basePath}${suffix}`),
      ...JAVASCRIPT_EXTENSIONS.slice(0, -1).map((suffix) => path.join(basePath, `index${suffix}`)),
      `${basePath}.json`,
      path.join(basePath, 'index.json'),
    ];
  }

  return existingCandidates(candidates.filter((candidate) => isInsideTheme(themeDirectory, candidate)));
}

function sassCandidates(basePath) {
  const extension = path.extname(basePath);

  if (extension && !SASS_EXTENSIONS.includes(extension) && extension !== CSS_EXTENSION) {
    return [];
  }

  if (extension) {
    if (extension === CSS_EXTENSION) {
      return [basePath];
    }

    return [basePath, path.join(path.dirname(basePath), `_${path.basename(basePath)}`)];
  }

  const directory = path.dirname(basePath);
  const basename = path.basename(basePath);
  // Match Sass partials and index files, plus CSS imports accepted by Sass.
  const fileCandidates = SASS_EXTENSIONS.flatMap((suffix) => [
    `${basePath}${suffix}`,
    path.join(directory, `_${basename}${suffix}`),
  ]);
  const indexCandidates = SASS_EXTENSIONS.flatMap((suffix) => [
    path.join(basePath, `_index${suffix}`),
    path.join(basePath, `index${suffix}`),
  ]);
  const cssCandidates = [
    `${basePath}${CSS_EXTENSION}`,
    path.join(directory, `_${basename}${CSS_EXTENSION}`),
  ];

  return [...fileCandidates, ...indexCandidates, ...cssCandidates];
}

function resolveSassCandidates(importer, specifier, themeDirectory) {
  if (!specifier || /^(?:[a-z]+:|\/\/|#)/i.test(specifier) || specifier.startsWith('~')) {
    return [];
  }

  const bases = [
    path.resolve(path.dirname(importer), specifier),
    path.resolve(themeDirectory, specifier),
  ];
  const candidates = [...new Set(bases.flatMap(sassCandidates))]
    .filter((candidate) => isInsideTheme(themeDirectory, candidate));

  return existingCandidates(candidates);
}

function parseSassSpecifiers(statement, directive) {
  const specifiers = [];
  let cursor = 0;

  while (cursor < statement.length) {
    while (/\s/.test(statement[cursor] || '')) {
      cursor += 1;
    }

    const quote = statement[cursor];

    if (quote !== '"' && quote !== "'") {
      break;
    }

    const end = statement.indexOf(quote, cursor + 1);

    if (end === -1) {
      break;
    }

    specifiers.push(statement.slice(cursor + 1, end));
    cursor = end + 1;

    if (directive !== 'import') {
      break;
    }

    while (/\s/.test(statement[cursor] || '')) {
      cursor += 1;
    }

    if (statement[cursor] !== ',') {
      break;
    }

    cursor += 1;
  }

  return specifiers;
}

function getSassImports(source) {
  // Parse local @import/@use/@forward paths while ignoring Sass comments.
  const uncommentedSource = source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
  const imports = [];
  const directivePattern = /@(import|use|forward)\s+([^;]+)(?:;|$)/g;

  for (const match of uncommentedSource.matchAll(directivePattern)) {
    imports.push(...parseSassSpecifiers(match[2], match[1]));
  }

  return imports;
}

function getCssImports(source) {
  // CSS can be imported from Sass or another CSS file; external URLs are filtered during resolution.
  const uncommentedSource = source.replace(/\/\*[\s\S]*?\*\//g, '');
  const imports = [];
  const importPattern = /@import\s+(?:url\(\s*)?(?:(['"])(.*?)\1|([^'"\s)]+))\s*\)?/gi;

  for (const match of uncommentedSource.matchAll(importPattern)) {
    imports.push(match[2] || match[3]);
  }

  return imports;
}

function resolveCssCandidates(importer, specifier, themeDirectory) {
  if (!specifier || /^(?:[a-z]+:|\/\/|#)/i.test(specifier) || specifier.startsWith('~')) {
    return [];
  }

  const basePath = path.resolve(path.dirname(importer), specifier);
  const extension = path.extname(basePath);
  let candidates = [];

  if (!extension) {
    candidates = [
      `${basePath}${CSS_EXTENSION}`,
      path.join(path.dirname(basePath), `_${path.basename(basePath)}${CSS_EXTENSION}`),
    ];
  } else if (extension === CSS_EXTENSION) {
    candidates = [basePath];
  }

  return existingCandidates(candidates.filter((candidate) => isInsideTheme(themeDirectory, candidate)));
}

function getJavaScriptImports(source, filename) {
  let ast;

  // Parse JSX and collect static, re-export, require, and literal dynamic imports from the AST.
  try {
    ast = babel.parseSync(source, {
      filename,
      configFile: false,
      babelrc: false,
      parserOpts: {sourceType: 'unambiguous', plugins: ['jsx']},
    });
  } catch {
    return [];
  }

  const imports = new Set();

  function visit(node) {
    if (!node || typeof node !== 'object') {
      return;
    }

    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }

    if (['ImportDeclaration', 'ExportNamedDeclaration', 'ExportAllDeclaration'].includes(node.type)
      && node.source?.type === 'StringLiteral') {
      imports.add(node.source.value);
    }

    if (node.type === 'CallExpression'
      && (node.callee?.type === 'Import'
        || (node.callee?.type === 'Identifier' && node.callee.name === 'require'))
      && node.arguments?.[0]?.type === 'StringLiteral') {
      imports.add(node.arguments[0].value);
    }

    if (node.type === 'ImportExpression' && node.source?.type === 'StringLiteral') {
      imports.add(node.source.value);
    }

    for (const [key, value] of Object.entries(node)) {
      if (key !== 'loc' && key !== 'comments' && key !== 'tokens') {
        visit(value);
      }
    }
  }

  visit(ast);

  return [...imports];
}

function createDependencyGraph(themeDirectory, entries) {
  const normalizedThemeDirectory = path.resolve(themeDirectory);
  const graph = new Map();

  // Store every transitive local dependency per entry so a partial change rebuilds only its consumers.
  for (const [name, source] of entries) {
    const entry = path.resolve(source);
    const dependencies = new Set();
    const visited = new Set();
    const entryExtension = path.extname(entry);

    function visit(file, type) {
      if (!isInsideTheme(normalizedThemeDirectory, file) || visited.has(file)) {
        return;
      }

      visited.add(file);
      dependencies.add(file);

      let contents;

      try {
        contents = fs.readFileSync(file, 'utf8');
      } catch {
        return;
      }

      let importedFiles;

      if (type === 'sass') {
        importedFiles = getSassImports(contents).flatMap((specifier) => resolveSassCandidates(
          file,
          specifier,
          normalizedThemeDirectory,
        ));
      } else if (type === 'css') {
        importedFiles = getCssImports(contents).flatMap((specifier) => resolveCssCandidates(
          file,
          specifier,
          normalizedThemeDirectory,
        ));
      } else {
        importedFiles = getJavaScriptImports(contents, file).flatMap((specifier) => resolveJavaScriptCandidates(
          file,
          specifier,
          normalizedThemeDirectory,
        ));
      }

      for (const importedFile of importedFiles) {
        dependencies.add(importedFile);
        const extension = path.extname(importedFile);

        if (type === 'sass' && SASS_EXTENSIONS.includes(extension)) {
          visit(importedFile, 'sass');
        } else if ((type === 'sass' || type === 'css') && extension === CSS_EXTENSION) {
          visit(importedFile, 'css');
        } else if (type === 'javascript' && JAVASCRIPT_EXTENSIONS.includes(extension)
          && extension !== '.json') {
          visit(importedFile, 'javascript');
        }
      }
    }

    visit(entry, SASS_EXTENSIONS.includes(entryExtension) ? 'sass' : 'javascript');
    graph.set(name, dependencies);
  }

  return graph;
}

function findAffectedEntries(changedFiles, entries, dependencyGraphs) {
  const changedPaths = new Set(changedFiles.map((file) => path.resolve(file)));
  const affected = new Map();

  // Multiple snapshots let watch mode account for both sides of add/unlink events.
  for (const [name, source] of entries) {
    const normalizedSource = path.resolve(source);
    const isAffected = changedPaths.has(normalizedSource)
      || dependencyGraphs.some((graph) => [...changedPaths].some((file) => graph.get(name)?.has(file)));

    if (isAffected) {
      affected.set(name, source);
    }
  }

  return affected;
}

function getRemovedEntries(previousEntries, currentEntries) {
  const currentNames = new Set(currentEntries.map(([name]) => name));

  return previousEntries.filter(([name]) => !currentNames.has(name));
}

function removeEntryArtifacts(themeDirectory, entries) {
  // An entry removed from source discovery must not leave its old bundle or source map behind.
  for (const [name, source] of entries) {
    const outputExtension = SASS_EXTENSIONS.includes(path.extname(source)) ? '.css' : '.js';
    const outputFile = path.resolve(themeDirectory, `${name}${outputExtension}`);
    const mapFile = `${outputFile}.map`;

    for (const file of [outputFile, mapFile]) {
      try {
        const fileStat = fs.lstatSync(file);

        if (fileStat.isFile() || fileStat.isSymbolicLink()) {
          fs.rmSync(file);
        }
      } catch (error) {
        if (error.code !== 'ENOENT') {
          throw error;
        }
      }
    }
  }
}

module.exports = {
  createDependencyGraph,
  findAffectedEntries,
  getRemovedEntries,
  removeEntryArtifacts,
};