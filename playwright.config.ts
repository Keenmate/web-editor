import { definePlaywrightConfig } from '@keenmate/web-components-devkit/playwright';

// Specs in e2e/ target fixture pages under test/*.html on kmwc.ports.dev; the preset's projects are
// Chromium + Firefox + WebKit (its desktop viewport is 1440 x 1024). Run WebKit in its own invocation
// on Windows (`--project=webkit`) — its workers can hang a combined run after the last test.
export default definePlaywrightConfig();
