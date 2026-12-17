const {spawn} = require('node:child_process');
const path = require('node:path');
const browserSync = require('browser-sync').create();

// Build the WordPress site URL from the same environment values used by the local Docker setup.
function getAppUrl() {
  const protocol = process.env.APP_PROTOCOL;
  const domain = process.env.APP_DOMAIN;
  const port = protocol === 'https' ? process.env.APP_HTTPS_PORT : process.env.APP_HTTP_PORT;

  if (!protocol || !domain) {
    throw new Error('APP_PROTOCOL and APP_DOMAIN must be set to start BrowserSync.');
  }

  return `${protocol}://${domain}${port && !['80', '443'].includes(port) ? `:${port}` : ''}`;
}

const appUrl = getAppUrl();
// Keep Vite's incremental build process and BrowserSync proxy in one lifecycle.
const vite = spawn(
  process.execPath,
  [path.resolve(__dirname, 'build-assets.js'), '--watch', '--mode', 'development'],
  {stdio: 'inherit'},
);

browserSync.init({
  proxy: appUrl,
  port: 3000,
  open: false,
  notify: false,
  ...(process.env.HOST_IP ? {host: process.env.HOST_IP} : {}),
  files: [
    // Reload only when compiled assets change; source edits are handled by build-assets.js.
    path.resolve(__dirname, '../assets/build/**/*.{css,js,ttf,woff,woff2}'),
    path.resolve(__dirname, '../blocks/**/build/**/*.{css,js}'),
  ],
});

function stop() {
  vite.kill();
  browserSync.exit();
}

// Shut down both child processes when Vite exits or the parent receives a termination signal.
vite.on('exit', (code) => {
  stop();
  process.exit(code || 0);
});

process.on('SIGINT', stop);
process.on('SIGTERM', stop);