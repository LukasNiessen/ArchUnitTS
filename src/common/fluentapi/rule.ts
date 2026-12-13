import { Filter, PatternTarget } from '../type';
import { writtenPattern } from '../regex-factory';

/**
 * Key of the method the built-in rules use to describe themselves in failure
 * messages. A symbol keeps the method out of the fluent API; `Symbol.for` lets
 * two copies of this package in one project still recognise each other's rules.
 * @internal
 */
export const RULE_DESCRIPTION: unique symbol = Symbol.for('archunit.ruleDescription');

/**
 * A pattern of a rule together with the regular expression it was compiled to.
 * @internal
 */
export interface CompiledPattern {
	/** The pattern as written, e.g. `src/ui/**` */
	readonly pattern: string;
	readonly regExp: RegExp;
}

/**
 * What a failure message says about the rule that failed.
 * @internal
 */
export interface RuleDescription {
	/**
	 * The rule as one sentence with its patterns as written, e.g.
	 * `files in folder 'src/ui/**' should not depend on files in folder 'src/db/**'`.
	 */
	readonly rule: string;
	/** The reason given with `because()`, if any. */
	readonly reason?: string;
	/** Patterns of the rule that were compiled to a regular expression. */
	readonly compiledPatterns: readonly CompiledPattern[];
	/**
	 * The absolute folder that the relative file paths in the rule's violations start
	 * from (the folder of the tsconfig), so they can be shown relative to the working
	 * directory. Unset when the paths need no translation.
	 */
	readonly projectRoot?: string;
}

/**
 * Returns the description of a built-in rule, or `undefined` for any other checkable.
 * Never throws: describing a rule must not hide its violations.
 * @internal
 */
export const describeRule = (checkable: unknown): RuleDescription | undefined => {
	try {
		const describe = (checkable as { [RULE_DESCRIPTION]?: unknown } | undefined)?.[
			RULE_DESCRIPTION
		];
		if (typeof describe !== 'function') {
			return undefined;
		}
		return asRuleDescription(describe.call(checkable));
	} catch {
		return undefined;
	}
};

/**
 * Accepts only well-formed descriptions, e.g. not those of an incompatible copy of this
 * package that shares the symbol.
 */
const asRuleDescription = (value: unknown): RuleDescription | undefined => {
	if (typeof value !== 'object' || value === null) {
		return undefined;
	}
	const { rule, reason, compiledPatterns, projectRoot } = value as Record<
		string,
		unknown
	>;
	if (typeof rule !== 'string') {
		return undefined;
	}
	return {
		rule,
		reason: typeof reason === 'string' ? reason : undefined,
		compiledPatterns: Array.isArray(compiledPatterns)
			? compiledPatterns.filter(
					(compiled): compiled is CompiledPattern =>
						typeof compiled?.pattern === 'string' &&
						compiled?.regExp instanceof RegExp
				)
			: [],
		projectRoot: typeof projectRoot === 'string' ? projectRoot : undefined,
	};
};

/**
 * Base class of the built-in rules: lets a rule carry the reason it exists.
 */
export abstract class ArchRule {
	private becauseReason?: string;

	/**
	 * Records why this rule exists. A failure of the rule prints the reason next to
	 * the rule, so whoever deals with the failure knows what the rule protects.
	 *
	 * @example
	 * ```typescript
	 * const rule = projectFiles()
	 *   .inFolder('src/ui/**')
	 *   .shouldNot()
	 *   .dependOnFiles()
	 *   .inFolder('src/db/**')
	 *   .because('the UI reaches the database only through services, which check permissions');
	 * ```
	 *
	 * @param reason Why the rule exists. Must not be empty.
	 * @returns this rule
	 */
	public because(reason: string): this {
		const trimmed = typeof reason === 'string' ? reason.trim() : '';
		if (trimmed.length === 0) {
			throw new Error('because() needs a reason that says why this rule exists.');
		}
		this.becauseReason = trimmed;
		return this;
	}

	/** @internal */
	public [RULE_DESCRIPTION](): RuleDescription {
		return {
			rule: this.describeRule(),
			reason: this.becauseReason,
			compiledPatterns: uniqueCompiledPatterns(this.compiledPatterns()),
			projectRoot: this.projectRoot(),
		};
	}

	/**
	 * Gives a rule that further chaining creates from this one the same reason.
	 * @internal
	 */
	protected keepReason<T extends ArchRule>(next: T): T {
		next.becauseReason = this.becauseReason;
		return next;
	}

	/**
	 * The rule as one sentence, with its patterns as written.
	 * @internal
	 */
	protected abstract describeRule(): string;

	/**
	 * Patterns of this rule that were compiled to a regular expression.
	 * @internal
	 */
	protected compiledPatterns(): CompiledPattern[] {
		return [];
	}

	/**
	 * The folder the relative file paths in this rule's violations start from, if they
	 * are not relative to the working directory already.
	 * @internal
	 */
	protected projectRoot(): string | undefined {
		return undefined;
	}
}

const QUALIFIERS: Record<PatternTarget, string> = {
	filename: 'with name',
	path: 'in path',
	'path-no-filename': 'in folder',
	classname: 'matching',
};

const unique = (values: string[]): string[] => [...new Set(values)];

const EXPECTATIONS: Record<PatternTarget, string> = {
	filename: 'have name',
	path: 'be in path',
	'path-no-filename': 'be in folder',
	classname: 'match',
};

const patternWithExclusions = (filter: Filter): string => {
	const exclusions = unique(
		(filter.exclusions ?? []).map((exclusion) => writtenPattern(exclusion))
	);
	const except = exclusions.length > 0 ? ` except ${exclusions.join(', ')}` : '';
	return `${writtenPattern(filter)}${except}`;
};

/**
 * One filter as a phrase, e.g. `in folder 'src/**' except 'src/legacy/**'`.
 * @internal
 */
export const describeFilter = (filter: Filter): string =>
	`${QUALIFIERS[filter.options.target ?? 'path']} ${patternWithExclusions(filter)}`;

/**
 * What a file should match, as a phrase after "should", e.g. `have name '*.service.ts'`.
 * @internal
 */
export const describeExpectation = (filter: Filter): string =>
	`${EXPECTATIONS[filter.options.target ?? 'path']} ${patternWithExclusions(filter)}`;

/**
 * What a rule selects, e.g. `files in folder 'src/ui/**'`, or just `classes`.
 * @internal
 */
export const describeSelection = (
	noun: 'files' | 'classes',
	filters: readonly Filter[],
	extraQualifiers: readonly string[] = []
): string => {
	const qualifiers = [...filters.map(describeFilter), ...extraQualifiers];
	return qualifiers.length === 0 ? noun : `${noun} ${qualifiers.join(' and ')}`;
};

const COMPARISONS: Record<string, string> = {
	below: 'below',
	'below-equal': 'at most',
	above: 'above',
	'above-equal': 'at least',
	equal: 'equal to',
};

/**
 * A threshold as a phrase, e.g. `below 0.8` or `at most 20`.
 * @internal
 */
export const describeThreshold = (comparison: string, threshold: number): string =>
	`${COMPARISONS[comparison] ?? comparison} ${threshold}`;

/**
 * The glob patterns among the filters, exclusions included, with their compiled regex.
 * @internal
 */
export const compiledGlobs = (filters: readonly Filter[]): CompiledPattern[] =>
	filters.flatMap((filter) => [
		...(filter.compiledFromGlob && typeof filter.pattern === 'string'
			? [{ pattern: filter.pattern, regExp: filter.regExp }]
			: []),
		...compiledGlobs(filter.exclusions ?? []),
	]);

const uniqueCompiledPatterns = (patterns: CompiledPattern[]): CompiledPattern[] => {
	const seen = new Set<string>();
	return patterns.filter((compiled) => {
		const key = `${compiled.pattern}\u0000${compiled.regExp.toString()}`;
		if (seen.has(key)) {
			return false;
		}
		seen.add(key);
		return true;
	});
};
