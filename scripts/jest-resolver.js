const fs = require('fs');
const path = require('path');

// When `dist/` exists after `npm run build`, directory imports pointing to the
// repository root (such as `from '../..'`) resolve via package.json's `"main": "dist/index.js"`,
// mixing compiled JS classes with TypeScript `src/` classes. Redirect back to `index.ts`.
const rawRootDir = path.resolve(__dirname, '..');
const realRootDir = fs.realpathSync(rawRootDir);
const distEntries = new Set([
	path.join(rawRootDir, 'dist', 'index.js'),
	path.join(realRootDir, 'dist', 'index.js'),
]);
const sourceEntry = path.join(realRootDir, 'index.ts');

module.exports = (request, options) => {
	const resolved = options.defaultResolver(request, options);
	return distEntries.has(resolved) ? sourceEntry : resolved;
};
