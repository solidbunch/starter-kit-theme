const path = require('node:path');
const {globSync} = require('glob');
const {babel} = require('@rollup/plugin-babel');
const {defineConfig} = require('vite');
const {generateFonts} = require('./build-scripts/build-fonts');

// Collect standalone theme and block entries; skip underscore-prefixed SCSS partials and block directories.
const assets = globSync(
  '{assets/src/styles/!(_)*.scss,assets/src/js/*.{js,jsx},assets/src/js/bootstrap/*.{js,jsx}}',
  {cwd: __dirname},
).concat(
  globSync(
    '{blocks/!(_)**/src/!(_)*.scss,blocks/!(_)**/src/*.{js,jsx}}',
    {cwd: __dirname},
  ),
);

// Preserve each source's folder structure under build/ and use output extensions expected by WordPress.
const input = Object.fromEntries(assets.map((source) => {
  const output = source
    .replace(/\/src\//, '/build/')
    .replace(/\.scss$/, '.css')
    .replace(/\.jsx$/, '.js');

  return [output.replace(/\.(css|js)$/, ''), path.resolve(__dirname, source)];
}));

// Generate icon fonts during builds and watch their inputs so icon/template edits regenerate them.
const fonts = {
  name: 'starter-kit-icon-fonts',
  async buildStart() {
    for (const iconPath of globSync('assets/images/{icons,block-icons}/*.svg', {cwd: __dirname})) {
      this.addWatchFile(path.resolve(__dirname, iconPath));
    }

    for (const templatePath of globSync('webfonts-loader/*.hbs', {cwd: __dirname})) {
      this.addWatchFile(path.resolve(__dirname, templatePath));
    }

    await generateFonts();
  },
};

module.exports = defineConfig(({mode}) => ({
  // The theme root is the base for source discovery and the per-entry output paths.
  root: __dirname,
  base: './',
  plugins: [
    fonts,
    babel({
      babelHelpers: 'runtime',
      extensions: ['.js', '.jsx'],
      // Apply the theme's Babel preset to source code only, not bundled dependencies.
      include: [
        path.resolve(__dirname, 'assets/src/**/*.js'),
        path.resolve(__dirname, 'assets/src/**/*.jsx'),
        path.resolve(__dirname, 'blocks/**/src/**/*.js'),
        path.resolve(__dirname, 'blocks/**/src/**/*.jsx'),
      ],
      exclude: /node_modules/,
    }),
  ],
  // Compile JSX into WordPress's wp.element API and transpile modern syntax for the supported browser target.
  oxc: {
    jsx: {
      runtime: 'classic',
      pragma: 'wp.element.createElement',
      pragmaFrag: 'wp.element.Fragment',
    },
    target: 'es2015',
  },
  css: {
    preprocessorOptions: {
      scss: {
        // Allow package imports such as Bootstrap and silence only the listed legacy Sass notices.
        includePaths: [path.resolve(__dirname, 'node_modules')],
        silenceDeprecations: ['import', 'global-builtin', 'color-functions', 'if-function'],
      },
    },
  },
  build: {
    target: 'es2015',
    // build-assets.js overrides this with each entry's matching build directory; keep Vite's fallback nested.
    outDir: 'build',
    // Entries are built separately, so one build must not erase the outputs of the previous entry.
    emptyOutDir: false,
    sourcemap: mode !== 'production',
    minify: mode === 'production',
    rolldownOptions: {
      checks: {
        bundlerTimings: false,
      },
      input,
      output: {
        entryFileNames: '[name].js',
        assetFileNames: '[name][extname]',
        codeSplitting: false,
      },
    },
  },
}));