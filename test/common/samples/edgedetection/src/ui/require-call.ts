export const loadLegacy = (): string => {
	// eslint-disable-next-line @typescript-eslint/no-require-imports
	const legacy = require('../db/legacy');
	return legacy.legacyQuery();
};
