import { Edge } from '../../common/extraction';
import { MapFunction, MappedEdge } from '../../common/projection';

export const identity = (): MapFunction => {
	return (edge) => ({
		sourceLabel: edge.source,
		targetLabel: edge.target,
	});
};
export const sliceByPattern = (pattern: string): MapFunction => {
	return sliceByRegex(slicePatternToRegExp(pattern));
};

/**
 * Finds the slice of a single file under a slice pattern such as `src/(**)/`, the
 * same way {@link sliceByPattern} does for both ends of a dependency.
 *
 * @returns for a file, its slice, or undefined when the file is in no slice
 */
export const sliceOfFile = (pattern: string): ((file: string) => string | undefined) => {
	const regexp = slicePatternToRegExp(pattern);
	return (file) => stripSlice(file, regexp);
};

/**
 * Compiles a slice pattern such as `src/(**)/` to the regular expression that finds the
 * slice of a file. The slice is the folder at the place of `(**)`, named as it is
 * (`user-profile`, `v1.2`, `[slug]`, `(group)`). When nothing follows `(**)`, a file
 * at that place is a slice too, named up to its first dot (`src/main.ts` is `main`).
 * The slice name is in the first group of the expression, or in the second one for a
 * file.
 */
export const slicePatternToRegExp = (pattern: string): RegExp => {
	const index = pattern.indexOf('(**)');

	if (index === -1) {
		throw new Error(
			"Could not find '(**)' inside slice pattern. It should contain exactly one occurance'(**)'"
		);
	}

	const unescapedPrefix = pattern.substring(0, index);
	const unescapedSuffix = pattern.substring(index + 4);

	if (unescapedSuffix.indexOf('(**)') !== -1) {
		throw new Error(
			"Found too many '(**)' inside slice pattern. It should contain exactly one occurance'(**)'"
		);
	}

	if ((unescapedPrefix + unescapedSuffix).includes('*')) {
		throw new Error(
			`Slice pattern '${pattern}' has a '*' outside of '(**)'. Slice patterns are not globs: write the folders before and after '(**)' as they are, for example 'src/(**)/' or 'src/features/(**)/'.`
		);
	}

	const prefix = escapeForRegexp(unescapedPrefix);
	const suffix = escapeForRegexp(unescapedSuffix);
	const regexp =
		suffix.length > 0
			? `^${prefix}([^/]+)${suffix}.*$`
			: `^${prefix}(?:([^/]+)\\/.*|([^/.]+)[^/]*)$`;

	return new RegExp(regexp);
};

const escapeForRegexp = (input: string): string => {
	return input.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&');
};

export const sliceByRegex = (regexp: RegExp): MapFunction => {
	return (edge: Edge): MappedEdge | undefined => {
		// Skip external edges
		if (edge.external) {
			return undefined;
		}

		const strippedSource = stripSlice(edge.source, regexp);
		if (strippedSource === undefined) {
			return undefined;
		}

		const strippedTarget = stripSlice(edge.target, regexp);
		if (strippedTarget === undefined) {
			return undefined;
		}

		// Skip self-references
		if (strippedSource === strippedTarget) {
			return undefined;
		}

		return {
			sourceLabel: strippedSource,
			targetLabel: strippedTarget,
		};
	};
};

const stripSlice = (
	relativeFileName: string,
	stripRegexp: RegExp
): string | undefined => {
	const strippedFileName = stripRegexp.exec(relativeFileName);
	if (strippedFileName === null) {
		return undefined;
	}

	// A folder is in the first group, a file in the second one
	return strippedFileName[1] ?? strippedFileName[2];
};

export const sliceByFileSuffix = (labeling: Map<string, string>): MapFunction => {
	return (edge: Edge): MappedEdge | undefined => {
		// Find matching labels for source and target files
		let sourceMatch: string | undefined;
		let targetMatch: string | undefined;

		for (const [suffix, label] of labeling.entries()) {
			// Check if source file matches this suffix
			if (edge.source.endsWith(`${suffix}.ts`)) {
				sourceMatch = label;
			}

			// Check if target file matches this suffix
			if (edge.target.endsWith(`${suffix}.ts`)) {
				targetMatch = label;
			}

			// If we found both matches, return immediately
			if (sourceMatch && targetMatch) {
				return {
					sourceLabel: sourceMatch,
					targetLabel: targetMatch,
				};
			}
		}

		return undefined;
	};
};
