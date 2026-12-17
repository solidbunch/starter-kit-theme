const fs = require('node:fs');
const path = require('node:path');
const {globSync} = require('glob');
const webfontsGenerator = require('@vusion/webfonts-generator');

// Each icon set has its own source SVGs, CSS template, and class naming contract.
const fontSets = [
  {
    name: 'block-icons',
    source: 'assets/images/block-icons/*.svg',
    template: 'block-icons-template-css.hbs',
    classPrefix: 'skb-',
    baseSelector: '.dashicons-skb',
    fixedWidth: true,
  },
  {
    name: 'icons',
    source: 'assets/images/icons/*.svg',
    template: 'icons-template-css.hbs',
    classPrefix: 'sk-',
    baseSelector: '.sk-icon',
    fixedWidth: false,
  },
];

function generateFont(fontSet) {
  return new Promise((resolve, reject) => {
    const themeDirectory = path.resolve(__dirname, '..');
    const outputDirectory = path.join(themeDirectory, 'assets/build/fonts', fontSet.name);

    webfontsGenerator({
      files: globSync(fontSet.source, {cwd: themeDirectory})
        .map((file) => path.resolve(themeDirectory, file)),
      dest: outputDirectory,
      fontName: fontSet.name,
      types: ['woff2'],
      css: true,
      cssDest: path.join(outputDirectory, `${fontSet.name}.font.css`),
      cssTemplate: path.join(themeDirectory, 'webfonts-loader', fontSet.template),
      templateOptions: {
        classPrefix: fontSet.classPrefix,
        baseSelector: fontSet.baseSelector,
      },
      fixedWidth: fontSet.fixedWidth,
    }, (error) => {
      if (error) {
        reject(error);
        return;
      }

      try {
        // Match the filename consumed by the theme while keeping the generator's fontName unchanged.
        fs.renameSync(
          path.join(outputDirectory, `${fontSet.name}.woff2`),
          path.join(outputDirectory, `app.${fontSet.name}.woff2`),
        );
        resolve();
      } catch (renameError) {
        reject(renameError);
      }
    });
  });
}

function generateFonts() {
  // The two independent font sets can be generated concurrently.
  return Promise.all(fontSets.map(generateFont));
}

module.exports = {generateFonts};