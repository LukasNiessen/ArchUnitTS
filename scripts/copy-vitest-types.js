const { copyFileSync } = require('fs');
const { resolve } = require('path');

// tsc never copies hand-written declaration files, so ship this one next to the compiled adapter.
const root = resolve(__dirname, '..');
const file = 'src/testing/vitest/vitest-matchers.d.mts';
copyFileSync(resolve(root, file), resolve(root, 'dist', file));
