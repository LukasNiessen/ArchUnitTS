import { LoggingOptions } from '..';
import { Violation } from '../assertion';

export interface CheckOptions {
	/**
	 * When true, allows empty tests (no violations created when no files match patterns)
	 * When false (default), creates EmptyTestViolation when no files match patterns
	 */
	allowEmptyTests?: boolean;

	/**
	 * Logging configuration for check execution
	 */
	logging?: LoggingOptions;

	/**
	 * When true, skips unreadable or invalid referenced TypeScript configs.
	 * The root config must always be valid. Defaults to false because skipping a
	 * referenced config can produce an incomplete dependency graph.
	 */
	ignoreReferencedConfigErrors?: boolean;

	/**
	 * Which references in a file count as dependencies. By default (`true`), every
	 * way of depending on a module counts: `import ... from './x'` and `import './x'`,
	 * re-exports (`export ... from './x'`, barrel files), `import x = require('./x')`,
	 * and lazy `import('./x')`, `require('./x')` and `import('./x').Type` anywhere in a
	 * file.
	 *
	 * Set it to `false` to count only top-level `import ... from './x'` and
	 * `import './x'` declarations, the graph of ArchUnitTS 2.6 and earlier. Rules then
	 * miss dependencies that go through a barrel file, a lazy import or `require()`.
	 */
	extendedDependencies?: boolean;

	clearCache?: boolean;
}

export interface Checkable {
	check(options?: CheckOptions): Promise<Violation[]>;
}
