const path = require('node:path');
const {spawn, spawnSync} = require('node:child_process');
const fs = require('node:fs');
const {build} = require('vite');
const {cleanBuildArtifacts} = require('./clean-build');
const {preserveFontUrlsPlugin} = require('./preserve-font-urls');
const {
  createDependencyGraph,
  findAffectedEntries,
  getRemovedEntries,
  removeEntryArtifacts,
} = require('./dependency-graph');

// Coordinate one-off and incremental builds while preserving the asset paths consumed by theme PHP.
// Read the requested Vite mode and whether this process should remain alive as a file watcher.
const modeIndex = process.argv.indexOf('--mode');
const mode = modeIndex === -1 ? 'production' : process.argv[modeIndex + 1];
const watch = process.argv.includes('--watch');

function createLintPlugin() {
  let initialLintComplete = false;
  let lintQueue = Promise.resolve();
  const themeDirectory = path.resolve(__dirname, '..');

  function runLint(tool, files) {
    const executable = path.resolve(themeDirectory, 'node_modules/.bin', tool);
    const result = spawnSync(executable, files, {
      cwd: themeDirectory,
      stdio: 'inherit',
    });

    if (result.error) {
      console.error(result.error);
    }
  }

  function runLintAsync(tool, files) {
    const executable = path.resolve(themeDirectory, 'node_modules/.bin', tool);

    return new Promise((resolve) => {
      const childProcess = spawn(executable, files, {
        cwd: themeDirectory,
        stdio: 'inherit',
      });

      childProcess.on('error', (error) => {
        console.error(error);
        resolve();
      });
      childProcess.on('close', (code) => {
        if (code !== 0) {
          console.error(`${tool} exited with code ${code}.`);
        }

        resolve();
      });
    });
  }

  function lintFiles(files) {
    const existingFiles = files.filter((file) => fs.existsSync(file));
    const javascriptFiles = existingFiles.filter((file) => ['.js', '.jsx'].includes(path.extname(file)));
    const styleFiles = existingFiles.filter((file) => path.extname(file) === '.scss');

    if (javascriptFiles.length === 0 && styleFiles.length === 0) {
      return lintQueue;
    }

    // Serialize lint batches to avoid overlapping processes when edits arrive quickly.
    lintQueue = lintQueue.then(async () => {
      await Promise.all([
        javascriptFiles.length ? runLintAsync('eslint', javascriptFiles) : Promise.resolve(),
        styleFiles.length ? runLintAsync('stylelint', styleFiles) : Promise.resolve(),
      ]);
    }).catch((error) => console.error(error));

    return lintQueue;
  }

  return {
    name: 'starter-kit-asset-lint',
    buildStart() {
      if (!initialLintComplete) {
        runLint('eslint', ['**/*.@(js|jsx)']);
        runLint('stylelint', ['assets/src/**/*.scss', 'blocks/!(_)**/src/*.scss']);
        initialLintComplete = true;
      }
    },
    lintFiles,
  };
}

function loadViteConfig() {
  const configPath = require.resolve('../vite.config');
  // Reload the config so watch mode can discover entries added or removed after startup.
  delete require.cache[configPath];

  return require(configPath)({mode});
}

function printBuildSummary(results, totalDuration) {
  const fileWidth = Math.max('File'.length, ...results.map(({name}) => name.length));
  const timeWidth = Math.max('Time'.length, ...results.map(({duration}) => `${duration} ms`.length));
  const rows = results.map(({name, duration, result}) => [
    name.padEnd(fileWidth),
    `${duration} ms`.padStart(timeWidth),
    formatBuildResult(result),
  ]);

  console.log(`\nAsset build summary (${results.length} ${results.length === 1 ? 'entry' : 'entries'}):`);
  console.log(`  ${'File'.padEnd(fileWidth)}  ${'Time'.padStart(timeWidth)}  Result`);
  rows.forEach((row) => console.log(`  ${row[0]}  ${row[1]}  ${row[2]}`));
  console.log('===================================================');
  console.log(`Mode ${mode}. Total build time: ${totalDuration} ms`);
  console.log('===================================================');
}

function formatBuildResult(result) {
  if (process.env.NO_COLOR !== undefined || (!process.stdout.isTTY && !process.env.FORCE_COLOR)) {
    return result;
  }

  const color = result === 'ok' ? '\u001b[32m' : '\u001b[31m';

  return `${color}${result}\u001b[0m`;
}

async function buildEntries(config, entries, lintPlugin, includeFonts = true) {
  const results = [];
  const buildStartedAt = Date.now();

  // Build each entry separately because theme PHP expects stable paths and JS/CSS use different formats.
  for (const [index, [name, source]] of entries.entries()) {
    const isStyleEntry = source.endsWith('.scss');
    const outputDirectory = path.resolve(config.root, path.dirname(name));
    const outputName = path.basename(name);
    const plugins = index === 0 && includeFonts
      ? config.plugins
      : config.plugins.filter((plugin) => plugin.name !== 'starter-kit-icon-fonts');
    const buildPlugins = [...plugins];

    if (index === 0 && lintPlugin) {
      buildPlugins.push(lintPlugin);
    }

    if (isStyleEntry) {
      buildPlugins.push(preserveFontUrlsPlugin(config.root, outputDirectory));
    }

    const startedAt = Date.now();

    try {
      await build({
        ...config,
        configFile: false,
        logLevel: 'warn',
        mode,
        build: {
          ...config.build,
          outDir: outputDirectory,
          rolldownOptions: {
            ...config.build.rolldownOptions,
            input: {[outputName]: source},
            output: {
              ...config.build.rolldownOptions.output,
              format: isStyleEntry ? 'es' : 'iife',
            },
          },
        },
        plugins: buildPlugins,
      });
      results.push({
        name: `${name}.${isStyleEntry ? 'css' : 'js'}`,
        duration: Date.now() - startedAt,
        result: 'ok',
      });
    } catch (error) {
      results.push({
        name: `${name}.${isStyleEntry ? 'css' : 'js'}`,
        duration: Date.now() - startedAt,
        result: 'failed',
      });
      printBuildSummary(results, Date.now() - buildStartedAt);
      throw error;
    }
  }

  if (results.length) {
    printBuildSummary(results, Date.now() - buildStartedAt);
  }
}

async function watchSourceFiles(lintPlugin) {
  const {watch: watchFiles} = await import('chokidar');
  const themeDirectory = path.resolve(__dirname, '..');
  const watchPaths = [
    'assets/src',
    'blocks',
    'assets/images/icons',
    'assets/images/block-icons',
    'webfonts-loader',
  ];
  // Restrict watching to source folders and font inputs; generated outputs must not trigger rebuild loops.
  const watcher = watchFiles(watchPaths, {
    cwd: themeDirectory,
    ignoreInitial: true,
    ignored: (file) => {
      const relativeFile = (path.isAbsolute(file) ? path.relative(themeDirectory, file) : file)
        .replace(/\\/g, '/')
        .replace(/^\/+|\/+$/g, '');

      if (relativeFile === 'assets/src' || relativeFile.startsWith('assets/src/')) {
        return false;
      }

      if (relativeFile === 'blocks') {
        return false;
      }

      if (relativeFile.startsWith('blocks/')) {
        const [, blockName, child] = relativeFile.split('/');

        return blockName.startsWith('_') || (child !== undefined && child !== 'src');
      }

      if (relativeFile === 'assets/images/icons' || relativeFile === 'assets/images/block-icons') {
        return false;
      }

      if (/^assets\/images\/(icons|block-icons)\/[^/]+\.svg$/.test(relativeFile)) {
        return false;
      }

      if (relativeFile === 'webfonts-loader') {
        return false;
      }

      return !/^webfonts-loader\/[^/]+\.hbs$/.test(relativeFile);
    },
    ...(process.env.WATCH_POLL ? {backend: 'polling', pollingInterval: 1000} : {}),
  });
  let currentEntries = Object.entries(loadViteConfig().build.rolldownOptions.input);
  let currentDependencyGraph = createDependencyGraph(themeDirectory, currentEntries);
  let rebuildTimer;
  let rebuildQueue = Promise.resolve();
  const pendingEvents = new Map();

  watcher.on('all', (event, file) => {
    if (!['add', 'change', 'unlink'].includes(event)) {
      return;
    }

    // Collect rapid filesystem events into one rebuild batch.
    pendingEvents.set(file, event);
    clearTimeout(rebuildTimer);
    rebuildTimer = setTimeout(() => {
      const changedEvents = new Map(pendingEvents);
      pendingEvents.clear();
      rebuildQueue = rebuildQueue.then(async () => {
        // Recreate the input list and graph so newly added or deleted entries are reflected immediately.
        const config = loadViteConfig();
        const entries = Object.entries(config.build.rolldownOptions.input);
        const dependencyGraph = createDependencyGraph(themeDirectory, entries);
        const changedFiles = [...changedEvents.keys()];
        const lintFiles = changedFiles
          .filter((changedFile) => changedEvents.get(changedFile) !== 'unlink')
          .map((changedFile) => path.resolve(themeDirectory, changedFile));

        void lintPlugin?.lintFiles(lintFiles);

        const fontFiles = changedFiles.filter((changedFile) => changedFile.startsWith('assets/images/icons/')
          || changedFile.startsWith('assets/images/block-icons/')
          || changedFile.startsWith('webfonts-loader/'));

        if (fontFiles.length) {
          await require('./build-fonts').generateFonts();
        }

        const sourceFiles = changedFiles.filter((changedFile) => !fontFiles.includes(changedFile));
        const compilableFiles = sourceFiles
          .filter((sourceFile) => ['.scss', '.css', '.js', '.jsx'].includes(path.extname(sourceFile)))
          .map((sourceFile) => path.resolve(themeDirectory, sourceFile));
        // Compare old and new graphs so removed or newly-resolved imports still invalidate their entry.
        const affectedEntries = findAffectedEntries(
          compilableFiles,
          entries,
          [currentDependencyGraph, dependencyGraph],
        );
        const removedEntries = getRemovedEntries(currentEntries, entries);

        removeEntryArtifacts(themeDirectory, removedEntries);

        if (affectedEntries.size) {
          await buildEntries(config, [...affectedEntries.entries()], lintPlugin, false);
        }

        currentEntries = entries;
        currentDependencyGraph = dependencyGraph;
      }).catch((error) => {
        console.error(error);
      });
    }, 150);
  });
  watcher.on('error', (error) => console.error(error));

  await new Promise((resolve, reject) => {
    watcher.once('ready', resolve);
    watcher.once('error', reject);
  });

  console.log('Watching source files for changes.');
}

async function buildAssets() {
  const themeDirectory = path.resolve(__dirname, '..');
  // Remove stale files in every mode (including old development maps before a production build).
  cleanBuildArtifacts(themeDirectory);

  const config = loadViteConfig();
  const entries = Object.entries(config.build.rolldownOptions.input);

  if (entries.length === 0) {
    throw new Error('No Vite asset entries were discovered.');
  }

  const lintPlugin = mode === 'production' ? null : createLintPlugin();
  await buildEntries(config, entries, lintPlugin);

  if (watch) {
    await watchSourceFiles(lintPlugin);
  }
}

buildAssets().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
