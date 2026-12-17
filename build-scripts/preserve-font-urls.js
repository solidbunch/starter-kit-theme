const path = require('node:path');
const {globSync} = require('glob');

const FONT_FILE_PATTERN = /\.(?:woff2?|ttf|otf|eot)$/i;
const FONT_URL_PATTERN = /url\((['"]?)([^'")]*?\.(?:woff2?|ttf|otf|eot)(?:[?#][^'")]*)?)\1\)/gi;

function getThemeFontFiles(themeDirectory) {
  const filesByBasename = new Map();

  // Map available font files by name so emitted CSS can be redirected to their stable theme paths.
  for (const file of globSync('assets/fonts/**/*', {cwd: themeDirectory, nodir: true})) {
    if (!FONT_FILE_PATTERN.test(file)) {
      continue;
    }

    const absolutePath = path.resolve(themeDirectory, file);
    const basename = path.basename(file);
    const files = filesByBasename.get(basename) || [];
    files.push(absolutePath);
    filesByBasename.set(basename, files);
  }

  return filesByBasename;
}

function preserveFontUrlsPlugin(themeDirectory, outputDirectory) {
  const fontFilesByBasename = getThemeFontFiles(themeDirectory);

  return {
    name: 'starter-kit-preserve-font-urls',
    generateBundle(_, bundle) {
      const emittedFontFiles = new Set();

      for (const asset of Object.values(bundle)) {
        if (asset.type !== 'asset' || !asset.fileName.endsWith('.css')) {
          continue;
        }

        asset.source = asset.source.toString().replace(FONT_URL_PATTERN, (match, quote, url) => {
          const suffixIndex = url.search(/[?#]/);
          const fontUrl = suffixIndex === -1 ? url : url.slice(0, suffixIndex);
          const suffix = suffixIndex === -1 ? '' : url.slice(suffixIndex);

          if (/^(?:[a-z][a-z\d+.-]*:|\/)/i.test(fontUrl)) {
            return match;
          }

          const basename = path.basename(fontUrl);
          const sourceFiles = fontFilesByBasename.get(basename) || [];

          // Do not guess if the theme contains multiple fonts with the same filename.
          if (sourceFiles.length !== 1) {
            return match;
          }

          const relativePath = path.relative(outputDirectory, sourceFiles[0]).split(path.sep).join('/');
          const stableUrl = relativePath.startsWith('.') ? relativePath : `./${relativePath}`;

          for (const fileName of Object.keys(bundle)) {
            if (path.basename(fileName) === basename && FONT_FILE_PATTERN.test(fileName)) {
              emittedFontFiles.add(fileName);
            }
          }

          return `url(${quote}${stableUrl}${suffix}${quote})`;
        });
      }

      for (const fileName of emittedFontFiles) {
        delete bundle[fileName];
      }
    },
  };
}

module.exports = {preserveFontUrlsPlugin};