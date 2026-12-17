const fs = require('node:fs');
const path = require('node:path');
const {globSync} = require('glob');

// Remove only generated web assets; fonts and third-party build folders are deliberately preserved.
const CLEAN_PATTERN = '**/build/**/*.{css,js,map,txt}';
const EXCLUDED_PATHS = ['vendor/**', 'vendor-custom/**', 'node_modules/**'];

function cleanBuildArtifacts(themeDirectory) {
  const files = globSync(CLEAN_PATTERN, {
    cwd: themeDirectory,
    ignore: EXCLUDED_PATHS,
  });

  for (const file of files) {
    const filePath = path.resolve(themeDirectory, file);
    const fileStat = fs.lstatSync(filePath);

    // Leave directories intact and unlink symlinks themselves rather than following their targets.
    if (fileStat.isFile() || fileStat.isSymbolicLink()) {
      fs.rmSync(filePath);
    }
  }
}

module.exports = {cleanBuildArtifacts};