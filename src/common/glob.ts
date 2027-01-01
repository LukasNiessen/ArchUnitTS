import picomatch from 'picomatch';

// The same options for every glob, so a glob compiles the same way on every OS: `/` is
// the only separator, `\` escapes, and `[!a]` is a negated class, as in a shell. Without
// fast paths, every glob is fully parsed, so messages show a clean RegExp
// (`^(?:z)$`, not `^(?:^(?:z)$)$`) and `*.ts` doesn't also accept `a.ts/`.
const OPTIONS: picomatch.PicomatchOptions = {
	posix: true,
	windows: false,
	fastpaths: false,
};

/**
 * The RegExp a rule pattern compiles to. Like TypeScript's include patterns, it matches
 * dot files and dot folders only where the glob names them, e.g. `src/.generated/**`.
 */
export function globToRegExp(glob: string): RegExp {
	return picomatch.makeRe(glob, OPTIONS);
}

/** A matcher for graph node labels. Unlike rule patterns, it also matches dot files and folders. */
export function graphNodeMatcher(glob: string): (label: string) => boolean {
	return picomatch(glob, { ...OPTIONS, dot: true });
}
