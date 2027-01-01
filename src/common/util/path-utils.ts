export const normalizeWindowsPaths = (input: string): string => {
	return input.replace(/\\/g, '/');
};

/**
 * Whether a path lies inside a `node_modules` folder, that is, whether one of its
 * segments is `node_modules`.
 */
export const isInNodeModules = (input: string): boolean =>
	input.split(/[\\/]/).includes('node_modules');
