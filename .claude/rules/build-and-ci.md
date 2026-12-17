# Build, lint, test, CI

## Node / build (`package.json`, `vite.config.js` — Vite)

Pinned engines: `node >=26 <27`, `npm >=11 <13`.

```bash
npm run dev      # Vite dev build, no minification
npm run watch    # Rebuild changed assets + BrowserSync reload (also exposed as foundation's `make watch`)
npm run prod     # Vite production build, minified
npm run test:build-babel # Verify Babel transpiles modern JS syntax
npm run test:build-clean # Verify development artifact cleanup and protected paths
npm run test:build-watch # Verify incremental watch dependencies and stale entry cleanup
npm run lint     # stylelint + eslint
npm run lint:js / lint:js:fix
npm run lint:style / lint:style:fix
```

`vite.config.js` discovers JS/JSX and SCSS inputs and writes the same stable paths the PHP asset
registrations expect. It also:

`build-scripts/build-assets.js` runs a separate Vite build for each entry, emitting standalone IIFE scripts
because WordPress registers them as classic scripts. JSX targets the existing `wp.element` runtime;
it does not import or bundle React. JavaScript and JSX are processed by the restored
`@wordpress/babel-preset-default` (`.babelrc`) and Vite's `es2015` build target, so modern JavaScript
syntax is transpiled for WordPress-supported browsers. This is syntax transpilation, not runtime
polyfill injection. Development builds retain ESLint/Stylelint checks, and watch mode rebuilds only
entries that depend on changed SCSS/CSS/JS modules while linting each debounced change batch once.

All build modes remove stale `.css`, `.js`, `.map`, and `.txt` files from `build/` directories once
before compilation, preserving `vendor/`, `vendor-custom/`, and `node_modules/`.

1. **Icon fonts** — `build-scripts/build-fonts.js` generates `icons` and `block-icons` WOFF2 fonts and
   CSS from SVGs in `assets/images/`, using the templates in `webfonts-loader/`.
2. **Block bundling** — automatically discovers each non-underscore-prefixed block's
   `src/*.scss`/`src/*.{js,jsx}` and compiles it into that block's own `build/`. The `_StarterBlock`
   template and any `_`-prefixed block folder are excluded from both the Vite input glob and PHP
   autoloader (`Init::loadBlocks()`).

ESLint uses the flat config in `eslint.config.mjs`. The Stylelint 13 preset stack is intentionally
kept until its legacy SCSS rules and sources are migrated together.

Besides blocks and icon fonts, Vite also compiles the theme-wide bundle from `assets/src/`:
`styles/theme.scss` (frontend, split into `layout/` partials — `_all`, `_header`, `_footer`,
`_type`, `_fonts`, `_contact-forms-7` — plus `utils/` mixins/functions/placeholders and
a `custom_bootstrap/` override layer for Bootstrap's Sass maps/variables) and separately
`styles/editor.scss` / `styles/admin.scss`; `js/app.js` (frontend) and `js/editor.js` (block
editor), each pulling in `js/FrontComponents/` or `js/EditorComponents/` respectively —
`EditorComponents/Handlers/{BlockHandlers,BlockEvents,BootstrapSpacers}.js` is the JS side of the
spacer/attribute system whose PHP counterpart is `BlockAbstract::generateSpacersClasses()` (see
`blocks/CLAUDE.md`). `js/bootstrap/*.js` are hand-picked individual Bootstrap 5 JS modules
(`alert`, `collapse`, `dropdown`, `offcanvas` — not the full bundle), registered piecemeal by
`Handlers\Front::enqueueBootstrap()`.

## PHP lint (`composer.json` scripts, `phpcs.xml`)

```bash
composer lint      # phpcs --standard=phpcs.xml   (PSR-12 + PHPCompatibilityWP)
composer lintfix    # phpcbf --standard=phpcs.xml  (auto-fixable subset only)
```

`phpcs.xml` excludes `vendor/`, `vendor-custom/`, `node_modules/`, `.git/`, `.github/`. Its
`testVersion="8.4-"` (open-ended range) matches `composer.json`'s `>=8.4` floor.

## Tests (`phpunit.xml`, `tests/`)

```bash
composer tests   # vendor/bin/phpunit -c phpunit.xml --colors=always --testdox
```

`StarterKitTests\` (PSR-4, `tests/`). Current coverage is narrow: `tests/Unit/Container/` tests the
PHP-DI container wiring itself (`ContainerTest.php` + `Fixtures/{Inner,Middle,Outer,...}.php`) —
there is no test coverage yet for Handlers, Repositories, or Blocks. `tests/bootstrap.php` is the
PHPUnit bootstrap — check it before assuming WP function stubs/mocks are available in a new test.

## CI (`.github/workflows/workflow-code-qa.yml`)

Runs on every push except `master`/`develop` (i.e. feature branches), plus manual
`workflow_dispatch`. Three sequential jobs, each depending on the previous via cache handoff
(`actions/cache` keyed by `github.run_number`, not restored across separate runs):
`php-code-sniffer` (`composer update` + `composer lint`) → `stylelint` (`npm run install-dev` +
`npm run lint:style`) → `eslint` (`npm run lint:js`). Runs `PHP_VERSION: '8.4'` / `NODE_VERSION: '26.15.0'`
— matches `composer.json`'s `>=8.4` floor, same as `phpcs.xml` and `README.MD` (see `conventions.md`
/ the theme's root `CLAUDE.md` — no PHP-version drift left anywhere in this repo as of this pass).
This workflow only lints; it does not run `composer tests` / PHPUnit and does not build/deploy — deployment is
entirely the foundation's CI (`ci.md` in the foundation root rules), which pulls this theme in via
Composer VCS (stable tag normally, `dev-develop` in the `dev` environment via
`composer run switch-theme-dev`).
