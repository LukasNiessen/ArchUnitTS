import { extractGraph, projectRootOf } from '../../common/extraction';
import {
	ArchRule,
	Checkable,
	CheckOptions,
	CompiledPattern,
	compiledGlobs,
	describeExpectation,
	describeSelection,
} from '../../common/fluentapi';
import { sharedLogger } from '../../common/util/logger';
import {
	projectEdges,
	perEdge,
	perInternalEdge,
	projectToNodes,
} from '../../common/projection';
import {
	gatherRegexMatchingViolations,
	gatherCycleViolations,
	gatherDependOnFileViolations,
	gatherCustomFileViolations,
	gatherExternalModuleViolations,
	gatherTransitiveDependencyViolations,
	CustomFileCondition,
	ExternalModuleSelection,
} from '../assertion';
import { Violation } from '../../common/assertion';
import { UserError } from '../../common/error/errors';
import { externalModulesOf } from '../../common/extraction/external-modules';
import { writtenPattern } from '../../common/regex-factory';
import { Filter, Pattern, PatternOptions, RegexFactory } from '../../common';

// Re-export types for external use
export type { FileInfo, CustomFileCondition } from '../assertion/custom-file-logic';

export const projectFiles = (tsConfigFilePath?: string): FileConditionBuilder => {
	return new FileConditionBuilder(tsConfigFilePath);
};

export const files = projectFiles;

export class FileConditionBuilder {
	constructor(readonly tsConfigFilePath?: string) {}

	public withName(name: Pattern, options?: PatternOptions): FilesShouldCondition {
		return new FilesShouldCondition(this, [
			RegexFactory.fileNameMatcher(name, options),
		]);
	}

	public inFolder(folder: Pattern, options?: PatternOptions): FilesShouldCondition {
		return new FilesShouldCondition(this, [
			RegexFactory.folderMatcher(folder, options),
		]);
	}

	public inPath(path: Pattern, options?: PatternOptions): FilesShouldCondition {
		return new FilesShouldCondition(this, [RegexFactory.pathMatcher(path, options)]);
	}
}

export class FilesShouldCondition {
	constructor(
		readonly fileCondition: FileConditionBuilder,
		readonly filters: Filter[]
	) {}

	public should(): PositiveMatchPatternFileConditionBuilder {
		return new PositiveMatchPatternFileConditionBuilder(this);
	}

	public shouldNot(): NegatedMatchPatternFileConditionBuilder {
		return new NegatedMatchPatternFileConditionBuilder(this);
	}

	public withName(name: Pattern, options?: PatternOptions): FilesShouldCondition {
		return new FilesShouldCondition(this.fileCondition, [
			...this.filters,
			RegexFactory.fileNameMatcher(name, options),
		]);
	}

	public inFolder(folder: Pattern, options?: PatternOptions): FilesShouldCondition {
		return new FilesShouldCondition(this.fileCondition, [
			...this.filters,
			RegexFactory.folderMatcher(folder, options),
		]);
	}

	public inPath(path: Pattern, options?: PatternOptions): FilesShouldCondition {
		return new FilesShouldCondition(this.fileCondition, [
			...this.filters,
			RegexFactory.pathMatcher(path, options),
		]);
	}

	/**
	 * Filter to a specific file by exact path match
	 * @param filePath Exact file path to match
	 */
	public inFile(filePath: string): FilesShouldCondition {
		return new FilesShouldCondition(this, [RegexFactory.exactFileMatcher(filePath)]);
	}
}

export class NegatedMatchPatternFileConditionBuilder {
	readonly isNegated: boolean = true;

	constructor(readonly filesShouldCondition: FilesShouldCondition) {}

	/**
	 * Forbids depending on the files that match. A file is not reported for the
	 * edge the graph gives it to itself, so the same folder on both sides checks
	 * that the files in it do not import one another.
	 *
	 * @example
	 * ```typescript
	 * projectFiles()
	 *   .inFolder('src/api/ports/**')
	 *   .shouldNot()
	 *   .dependOnFiles()
	 *   .inFolder('src/api/ports/**');
	 * ```
	 */
	public dependOnFiles(): DependOnFileConditionBuilder {
		return new DependOnFileConditionBuilder(this);
	}

	/**
	 * Forbids depending on files directly or through other files, for example through
	 * a barrel file: `domain/order.ts → shared/index.ts → infra/db.ts`. There is one
	 * violation per selected file, with the shortest chain to the nearest forbidden file.
	 *
	 * @example
	 * ```typescript
	 * projectFiles()
	 *   .inFolder('src/domain/**')
	 *   .shouldNot()
	 *   .transitivelyDependOnFiles()
	 *   .inFolder('src/infra/**');
	 * ```
	 */
	public transitivelyDependOnFiles(): TransitiveDependOnFileConditionBuilder {
		return new TransitiveDependOnFileConditionBuilder(this);
	}

	/**
	 * Forbids using npm packages, workspace packages or Node.js built-ins: those that
	 * match a pattern, or those that the file's package.json lists only as
	 * devDependencies or does not list at all.
	 *
	 * @example
	 * ```typescript
	 * projectFiles().inFolder('src/ui/**').shouldNot().dependOnExternalModules().matching('kysely');
	 * projectFiles().inFolder('src/domain/**').shouldNot().dependOnExternalModules().matching('node:*');
	 * projectFiles().inFolder('src/**').shouldNot().dependOnExternalModules().thatAreDevDependencies();
	 * projectFiles().inFolder('src/**').shouldNot().dependOnExternalModules().thatAreUndeclared();
	 * ```
	 */
	public dependOnExternalModules(): NegatedExternalModuleConditionBuilder {
		return new NegatedExternalModuleConditionBuilder(this);
	}

	public beInFolder(
		folder: Pattern,
		options?: PatternOptions
	): MatchPatternFileCondition {
		return new MatchPatternFileCondition(
			this,
			RegexFactory.folderMatcher(folder, options)
		);
	}

	public haveName(
		pattern: Pattern,
		options?: PatternOptions
	): MatchPatternFileCondition {
		return new MatchPatternFileCondition(
			this,
			RegexFactory.fileNameMatcher(pattern, options)
		);
	}

	public beInPath(
		pattern: Pattern,
		options?: PatternOptions
	): MatchPatternFileCondition {
		return new MatchPatternFileCondition(
			this,
			RegexFactory.pathMatcher(pattern, options)
		);
	}

	public adhereTo(
		condition: CustomFileCondition,
		message: string
	): CustomFileCheckableCondition {
		return new CustomFileCheckableCondition(
			this.filesShouldCondition.fileCondition.tsConfigFilePath,
			condition,
			message,
			this.filesShouldCondition.filters,
			this.isNegated
		);
	}
}

export class PositiveMatchPatternFileConditionBuilder {
	readonly isNegated: boolean = false;

	constructor(readonly filesShouldCondition: FilesShouldCondition) {}

	public haveNoCycles(): CycleFreeFileCondition {
		return new CycleFreeFileCondition(this);
	}

	public dependOnFiles(): DependOnFileConditionBuilder {
		return new DependOnFileConditionBuilder(this);
	}

	/**
	 * Allows only the npm packages, workspace packages and Node.js built-ins that match
	 * one of the patterns given to `matching()`. Every other one is a violation.
	 *
	 * @example
	 * ```typescript
	 * projectFiles()
	 *   .inFolder('src/domain/**')
	 *   .should()
	 *   .onlyDependOnExternalModules()
	 *   .matching('zod', 'date-fns');
	 * ```
	 */
	public onlyDependOnExternalModules(): ExternalModuleConditionBuilder {
		return new ExternalModuleConditionBuilder(this);
	}

	public beInFolder(
		folder: Pattern,
		options?: PatternOptions
	): MatchPatternFileCondition {
		return new MatchPatternFileCondition(
			this,
			RegexFactory.folderMatcher(folder, options)
		);
	}

	public haveName(
		pattern: Pattern,
		options?: PatternOptions
	): MatchPatternFileCondition {
		return new MatchPatternFileCondition(
			this,
			RegexFactory.fileNameMatcher(pattern, options)
		);
	}

	public beInPath(
		pattern: Pattern,
		options?: PatternOptions
	): MatchPatternFileCondition {
		return new MatchPatternFileCondition(
			this,
			RegexFactory.pathMatcher(pattern, options)
		);
	}

	public adhereTo(
		condition: CustomFileCondition,
		message: string
	): CustomFileCheckableCondition {
		return new CustomFileCheckableCondition(
			this.filesShouldCondition.fileCondition.tsConfigFilePath,
			condition,
			message,
			this.filesShouldCondition.filters,
			this.isNegated
		);
	}
}

/** The builder after `should()` or `shouldNot()`. */
export type MatchPatternFileConditionBuilder =
	NegatedMatchPatternFileConditionBuilder | PositiveMatchPatternFileConditionBuilder;

export class DependOnFileConditionBuilder {
	constructor(
		readonly matchPatternFileConditionBuilder: MatchPatternFileConditionBuilder
	) {}

	public withName(name: Pattern, options?: PatternOptions): DependOnFileCondition {
		return new DependOnFileCondition(this, [
			RegexFactory.fileNameMatcher(name, options),
		]);
	}

	public inFolder(folder: Pattern, options?: PatternOptions): DependOnFileCondition {
		return new DependOnFileCondition(this, [
			RegexFactory.folderMatcher(folder, options),
		]);
	}

	public inPath(folder: Pattern, options?: PatternOptions): DependOnFileCondition {
		return new DependOnFileCondition(this, [
			RegexFactory.pathMatcher(folder, options),
		]);
	}
}

export class DependOnFileCondition extends ArchRule implements Checkable {
	constructor(
		readonly dependOnFileConditionBuilder: DependOnFileConditionBuilder,
		readonly dependencyFilters: Filter[]
	) {
		super();
	}

	public inPath(pattern: Pattern, options?: PatternOptions): DependOnFileCondition {
		return this.keepReason(
			new DependOnFileCondition(this.dependOnFileConditionBuilder, [
				...this.dependencyFilters,
				RegexFactory.pathMatcher(pattern, options),
			])
		);
	}

	public withName(name: Pattern, options?: PatternOptions): DependOnFileCondition {
		return this.keepReason(
			new DependOnFileCondition(this.dependOnFileConditionBuilder, [
				...this.dependencyFilters,
				RegexFactory.fileNameMatcher(name, options),
			])
		);
	}

	public inFolder(folder: Pattern, options?: PatternOptions): DependOnFileCondition {
		return this.keepReason(
			new DependOnFileCondition(this.dependOnFileConditionBuilder, [
				...this.dependencyFilters,
				RegexFactory.folderMatcher(folder, options),
			])
		);
	}

	protected describeRule(): string {
		const builder =
			this.dependOnFileConditionBuilder.matchPatternFileConditionBuilder;
		const verb = builder.isNegated ? 'should not depend on' : 'should depend on';
		return `${describeSelection('files', builder.filesShouldCondition.filters)} ${verb} ${describeSelection('files', this.dependencyFilters)}`;
	}

	protected compiledPatterns(): CompiledPattern[] {
		return compiledGlobs([
			...this.dependOnFileConditionBuilder.matchPatternFileConditionBuilder
				.filesShouldCondition.filters,
			...this.dependencyFilters,
		]);
	}

	protected projectRoot(): string | undefined {
		return projectRootOf(
			this.dependOnFileConditionBuilder.matchPatternFileConditionBuilder
				.filesShouldCondition.fileCondition.tsConfigFilePath
		);
	}

	public async check(options?: CheckOptions): Promise<Violation[]> {
		const ruleName = `Dependency check: ${this.dependencyFilters.length} filters`;

		sharedLogger.startCheck(ruleName, options?.logging);
		sharedLogger.logProgress(
			'Extracting project graph for dependency analysis...',
			options?.logging
		);

		const configFileName =
			this.dependOnFileConditionBuilder.matchPatternFileConditionBuilder
				.filesShouldCondition.fileCondition.tsConfigFilePath;

		const graph = await extractGraph(configFileName, options);

		const projectedEdges = projectEdges(graph, perEdge());
		sharedLogger.logProgress(
			`Analyzing dependencies across ${projectedEdges.length} edges`,
			options?.logging
		);

		projectedEdges.forEach((edge) =>
			sharedLogger.info(
				options?.logging,
				`Found edge: From ${edge.sourceLabel} to ${edge.targetLabel}`
			)
		);

		sharedLogger.info(
			options?.logging,
			'Filters, objectPatterns:',
			this.dependOnFileConditionBuilder.matchPatternFileConditionBuilder
				.filesShouldCondition.filters
		);
		sharedLogger.info(
			options?.logging,
			'Filters, subjectPatterns:',
			this.dependencyFilters
		);

		const violations = gatherDependOnFileViolations(
			projectedEdges,
			this.dependOnFileConditionBuilder.matchPatternFileConditionBuilder
				.filesShouldCondition.filters,
			this.dependencyFilters,
			this.dependOnFileConditionBuilder.matchPatternFileConditionBuilder.isNegated,
			options?.allowEmptyTests || false
		);

		// Log violations if logging is enabled
		violations.forEach((violation) => {
			sharedLogger.logViolation(
				`Dependency violation: ${JSON.stringify(violation)}`,
				options?.logging
			);
		});

		sharedLogger.endCheck(ruleName, violations.length, options?.logging);
		return violations;
	}
}

export class TransitiveDependOnFileConditionBuilder {
	constructor(
		readonly matchPatternFileConditionBuilder: NegatedMatchPatternFileConditionBuilder
	) {}

	public withName(
		name: Pattern,
		options?: PatternOptions
	): TransitiveDependOnFileCondition {
		return new TransitiveDependOnFileCondition(this, [
			RegexFactory.fileNameMatcher(name, options),
		]);
	}

	public inFolder(
		folder: Pattern,
		options?: PatternOptions
	): TransitiveDependOnFileCondition {
		return new TransitiveDependOnFileCondition(this, [
			RegexFactory.folderMatcher(folder, options),
		]);
	}

	public inPath(
		path: Pattern,
		options?: PatternOptions
	): TransitiveDependOnFileCondition {
		return new TransitiveDependOnFileCondition(this, [
			RegexFactory.pathMatcher(path, options),
		]);
	}
}

/**
 * Selected files must not depend on the given files, directly or through other files.
 * One violation is reported per selected file that reaches a forbidden file, with the
 * shortest chain to the nearest one. Chains end at the first forbidden file and do not
 * go through other selected files, which are reported themselves.
 */
export class TransitiveDependOnFileCondition extends ArchRule implements Checkable {
	constructor(
		readonly transitiveDependOnFileConditionBuilder: TransitiveDependOnFileConditionBuilder,
		readonly dependencyFilters: Filter[]
	) {
		super();
	}

	public inPath(
		pattern: Pattern,
		options?: PatternOptions
	): TransitiveDependOnFileCondition {
		return this.keepReason(
			new TransitiveDependOnFileCondition(
				this.transitiveDependOnFileConditionBuilder,
				[...this.dependencyFilters, RegexFactory.pathMatcher(pattern, options)]
			)
		);
	}

	public withName(
		name: Pattern,
		options?: PatternOptions
	): TransitiveDependOnFileCondition {
		return this.keepReason(
			new TransitiveDependOnFileCondition(
				this.transitiveDependOnFileConditionBuilder,
				[...this.dependencyFilters, RegexFactory.fileNameMatcher(name, options)]
			)
		);
	}

	public inFolder(
		folder: Pattern,
		options?: PatternOptions
	): TransitiveDependOnFileCondition {
		return this.keepReason(
			new TransitiveDependOnFileCondition(
				this.transitiveDependOnFileConditionBuilder,
				[...this.dependencyFilters, RegexFactory.folderMatcher(folder, options)]
			)
		);
	}

	private get filesShouldCondition(): FilesShouldCondition {
		return this.transitiveDependOnFileConditionBuilder
			.matchPatternFileConditionBuilder.filesShouldCondition;
	}

	protected describeRule(): string {
		return `${describeSelection('files', this.filesShouldCondition.filters)} should not transitively depend on ${describeSelection('files', this.dependencyFilters)}`;
	}

	protected compiledPatterns(): CompiledPattern[] {
		return compiledGlobs([
			...this.filesShouldCondition.filters,
			...this.dependencyFilters,
		]);
	}

	protected projectRoot(): string | undefined {
		return projectRootOf(this.filesShouldCondition.fileCondition.tsConfigFilePath);
	}

	public async check(options?: CheckOptions): Promise<Violation[]> {
		const ruleName = 'Transitive dependency check';
		sharedLogger.startCheck(ruleName, options?.logging);
		const graph = await extractGraph(
			this.filesShouldCondition.fileCondition.tsConfigFilePath,
			options
		);
		const violations = gatherTransitiveDependencyViolations(
			graph,
			this.filesShouldCondition.filters,
			this.dependencyFilters,
			options?.allowEmptyTests || false
		);
		sharedLogger.endCheck(ruleName, violations.length, options?.logging);
		return violations;
	}
}

export class ExternalModuleConditionBuilder {
	constructor(
		readonly matchPatternFileConditionBuilder: MatchPatternFileConditionBuilder
	) {}

	/**
	 * The npm packages, workspace packages or Node.js built-ins the rule is about; a
	 * module is one of them when it matches any of the patterns.
	 *
	 * A string is a glob matched against the package name (`'kysely'`, `'@nestjs/*'`)
	 * and against the import as written (`'lodash/fp'`, `'rxjs/internal/**'`). Built-ins
	 * are matched with and without `node:`, so `'node:*'` matches every built-in, and
	 * `'fs'` matches `import 'node:fs'` too.
	 *
	 * @param patterns at least one glob or regular expression
	 */
	public matching(...patterns: Pattern[]): DependOnExternalModuleCondition {
		return new DependOnExternalModuleCondition(this, modulePatterns(patterns));
	}
}

export class NegatedExternalModuleConditionBuilder extends ExternalModuleConditionBuilder {
	/**
	 * Forbids packages that the package.json closest to the file lists only as
	 * `devDependencies`. Imports of types only are fine, as TypeScript removes them:
	 * `import type`, and `import { type A }` unless `verbatimModuleSyntax` keeps it.
	 */
	public thatAreDevDependencies(): PackageJsonDependencyCondition {
		return new PackageJsonDependencyCondition(this, 'devDependencies');
	}

	/**
	 * Forbids packages that the package.json closest to the file does not list in
	 * `dependencies`, `devDependencies`, `peerDependencies`, `optionalDependencies` or
	 * `bundleDependencies`. Such a package may be installed today as a dependency of
	 * another one, and missing tomorrow. The package itself, Node.js built-ins, and
	 * type-only imports of packages whose `@types` package is listed are fine.
	 */
	public thatAreUndeclared(): PackageJsonDependencyCondition {
		return new PackageJsonDependencyCondition(this, 'undeclared');
	}
}

const modulePatterns = (patterns: Pattern[]): Filter[] => {
	if (patterns.length === 0) {
		throw new UserError(
			"matching() needs at least one pattern, for example matching('kysely') or matching('node:*')."
		);
	}
	// Module names are package names or built-ins, which start with none of these
	const path = patterns.find(
		(pattern) => typeof pattern === 'string' && /^[./#]/.test(pattern)
	);
	if (path !== undefined) {
		throw new UserError(
			`matching('${String(path)}') names a path, which no external module matches. External modules are matched by package name or built-in, for example matching('kysely'), matching('@acme/*') or matching('node:*'). Rules on the files of the project are dependOnFiles() and transitivelyDependOnFiles().`
		);
	}
	return patterns.map((pattern) => RegexFactory.pathMatcher(pattern));
};

/**
 * Selected files must not use the external modules that match one of the patterns
 * (`shouldNot().dependOnExternalModules()`), or may use only those
 * (`should().onlyDependOnExternalModules()`).
 */
export class DependOnExternalModuleCondition extends ArchRule implements Checkable {
	constructor(
		readonly externalModuleConditionBuilder: ExternalModuleConditionBuilder,
		readonly modulePatterns: Filter[]
	) {
		super();
	}

	/**
	 * More patterns: a module is selected when it matches any pattern, so chained
	 * `matching()` calls combine with OR. Chained file filters, such as
	 * `inFolder(...).withName(...)`, combine with AND.
	 */
	public matching(...patterns: Pattern[]): DependOnExternalModuleCondition {
		return this.keepReason(
			new DependOnExternalModuleCondition(this.externalModuleConditionBuilder, [
				...this.modulePatterns,
				...modulePatterns(patterns),
			])
		);
	}

	protected describeRule(): string {
		const builder =
			this.externalModuleConditionBuilder.matchPatternFileConditionBuilder;
		const modules = this.modulePatterns
			.map((pattern) => writtenPattern(pattern))
			.join(' or ');
		const verb = builder.isNegated ? 'should not depend on' : 'should only depend on';
		return `${describeSelection('files', builder.filesShouldCondition.filters)} ${verb} external modules matching ${modules}`;
	}

	protected compiledPatterns(): CompiledPattern[] {
		return compiledGlobs([
			...this.externalModuleConditionBuilder.matchPatternFileConditionBuilder
				.filesShouldCondition.filters,
			...this.modulePatterns,
		]);
	}

	protected projectRoot(): string | undefined {
		return projectRootOf(
			this.externalModuleConditionBuilder.matchPatternFileConditionBuilder
				.filesShouldCondition.fileCondition.tsConfigFilePath
		);
	}

	public async check(options?: CheckOptions): Promise<Violation[]> {
		return checkExternalModules(
			this.externalModuleConditionBuilder.matchPatternFileConditionBuilder,
			{ kind: 'matching', patterns: this.modulePatterns },
			options
		);
	}
}

/**
 * Selected files must not use packages that their package.json lists only as
 * devDependencies, or does not list at all.
 */
export class PackageJsonDependencyCondition extends ArchRule implements Checkable {
	constructor(
		readonly externalModuleConditionBuilder: NegatedExternalModuleConditionBuilder,
		readonly kind: 'devDependencies' | 'undeclared'
	) {
		super();
	}

	protected describeRule(): string {
		const builder =
			this.externalModuleConditionBuilder.matchPatternFileConditionBuilder;
		const modules =
			this.kind === 'devDependencies'
				? 'packages that their package.json lists only as devDependencies'
				: 'packages that their package.json does not list';
		return `${describeSelection('files', builder.filesShouldCondition.filters)} should not depend on ${modules}`;
	}

	protected compiledPatterns(): CompiledPattern[] {
		return compiledGlobs(
			this.externalModuleConditionBuilder.matchPatternFileConditionBuilder
				.filesShouldCondition.filters
		);
	}

	protected projectRoot(): string | undefined {
		return projectRootOf(
			this.externalModuleConditionBuilder.matchPatternFileConditionBuilder
				.filesShouldCondition.fileCondition.tsConfigFilePath
		);
	}

	public async check(options?: CheckOptions): Promise<Violation[]> {
		return checkExternalModules(
			this.externalModuleConditionBuilder.matchPatternFileConditionBuilder,
			{ kind: this.kind },
			options
		);
	}
}

const checkExternalModules = async (
	builder: MatchPatternFileConditionBuilder,
	selection: ExternalModuleSelection,
	options?: CheckOptions
): Promise<Violation[]> => {
	const ruleName = `External module check (${selection.kind})`;
	sharedLogger.startCheck(ruleName, options?.logging);
	const graph = await extractGraph(
		builder.filesShouldCondition.fileCondition.tsConfigFilePath,
		options
	);
	const files = [
		...new Set(graph.flatMap((edge) => (edge.external ? [] : [edge.source]))),
	];
	const violations = gatherExternalModuleViolations(
		files,
		externalModulesOf(graph),
		builder.filesShouldCondition.filters,
		selection,
		builder.isNegated,
		options?.allowEmptyTests || false
	);
	sharedLogger.endCheck(ruleName, violations.length, options?.logging);
	return violations;
};

export class CycleFreeFileCondition extends ArchRule implements Checkable {
	constructor(
		readonly matchPatternFileConditionBuilder: MatchPatternFileConditionBuilder
	) {
		super();
	}

	protected describeRule(): string {
		return `${describeSelection('files', this.matchPatternFileConditionBuilder.filesShouldCondition.filters)} should have no cycles`;
	}

	protected compiledPatterns(): CompiledPattern[] {
		return compiledGlobs(
			this.matchPatternFileConditionBuilder.filesShouldCondition.filters
		);
	}

	protected projectRoot(): string | undefined {
		return projectRootOf(
			this.matchPatternFileConditionBuilder.filesShouldCondition.fileCondition
				.tsConfigFilePath
		);
	}

	/**
	 * Executes the cycle detection check by analyzing import/export relationships.
	 * Only checks internal dependencies (within the project) and ignores external libraries.
	 *
	 * @param options Optional check options including allowEmptyTests and logging
	 * @returns Promise<Violation[]> Array of violations representing detected cycles
	 */
	public async check(options?: CheckOptions): Promise<Violation[]> {
		const ruleName = 'Cycle detection check';

		sharedLogger.startCheck(ruleName, options?.logging);
		sharedLogger.logProgress(
			'Extracting project graph for cycle detection...',
			options?.logging
		);

		const configFileName =
			this.matchPatternFileConditionBuilder.filesShouldCondition.fileCondition
				.tsConfigFilePath;
		const graph = await extractGraph(configFileName, options);

		const projectedEdges = projectEdges(graph, perInternalEdge());

		sharedLogger.logProgress(
			`Analyzing ${projectedEdges.length} internal dependencies for cycles`,
			options?.logging
		);
		projectedEdges.forEach((edge) =>
			sharedLogger.info(
				options?.logging,
				`Found edge: From ${edge.sourceLabel} to ${edge.targetLabel}`
			)
		);

		sharedLogger.info(
			options?.logging,
			'Filters:',
			this.matchPatternFileConditionBuilder.filesShouldCondition.filters
		);

		const violations = gatherCycleViolations(
			projectedEdges,
			this.matchPatternFileConditionBuilder.filesShouldCondition.filters,
			options
		);

		violations.forEach((violation) => {
			sharedLogger.logViolation(
				`Cycle detected: ${JSON.stringify(violation)}`,
				options?.logging
			);
		});
		sharedLogger.endCheck(ruleName, violations.length, options?.logging);

		return violations;
	}
}

export class MatchPatternFileCondition extends ArchRule implements Checkable {
	constructor(
		readonly matchPatternFileConditionBuilder: MatchPatternFileConditionBuilder,
		readonly filter: Filter
	) {
		super();
	}

	protected describeRule(): string {
		const verb = this.matchPatternFileConditionBuilder.isNegated
			? 'should not'
			: 'should';
		return `${describeSelection('files', this.matchPatternFileConditionBuilder.filesShouldCondition.filters)} ${verb} ${describeExpectation(this.filter)}`;
	}

	protected compiledPatterns(): CompiledPattern[] {
		return compiledGlobs([
			...this.matchPatternFileConditionBuilder.filesShouldCondition.filters,
			this.filter,
		]);
	}

	protected projectRoot(): string | undefined {
		return projectRootOf(
			this.matchPatternFileConditionBuilder.filesShouldCondition.fileCondition
				.tsConfigFilePath
		);
	}

	/**
	 * Executes the pattern matching check against the selected files.
	 *
	 * For positive assertions (should): Validates that files match the pattern.
	 * For negative assertions (shouldNot): Validates that files do NOT match the pattern.
	 *
	 * @param options Optional check options including allowEmptyTests and logging
	 * @returns Promise<Violation[]> Array of violations found during the check
	 */
	public async check(options?: CheckOptions): Promise<Violation[]> {
		const ruleName = `Pattern matching: ${this.filter.regExp}`;

		sharedLogger.startCheck(ruleName, options?.logging);
		sharedLogger.logProgress('Extracting project graph...', options?.logging);

		const configFileName =
			this.matchPatternFileConditionBuilder.filesShouldCondition.fileCondition
				.tsConfigFilePath;
		const graph = await extractGraph(configFileName, options);

		const projectedNodes = projectToNodes(graph);

		sharedLogger.logProgress(
			`Processing ${projectedNodes.length} files`,
			options?.logging
		);
		projectedNodes.forEach((node) =>
			sharedLogger.info(options?.logging, `Found file: ${node.label}`)
		);

		sharedLogger.info(options?.logging, 'Filter:', this.filter);
		sharedLogger.info(
			options?.logging,
			'Precondition filters:',
			this.matchPatternFileConditionBuilder.filesShouldCondition.filters
		);

		const violations = gatherRegexMatchingViolations(
			projectedNodes,
			this.filter,
			this.matchPatternFileConditionBuilder.filesShouldCondition.filters,
			this.matchPatternFileConditionBuilder.isNegated,
			options
		);

		violations.forEach((violation) => {
			sharedLogger.logViolation(
				`Pattern violation: ${JSON.stringify(violation)}`,
				options?.logging
			);
		});
		sharedLogger.endCheck(ruleName, violations.length, options?.logging);

		return violations;
	}
}

/**
 * Custom condition for checking files using user-defined logic.
 * This class allows for highly flexible architectural rules that can't be
 * expressed through the standard API methods. Users can define custom
 * functions that receive file information and return boolean results.
 *
 * The custom condition function receives a FileInfo object containing
 * details about each file including path, content, exports, imports, etc.
 *
 * @example
 * ```typescript
 * // Custom rule: files should have specific exports
 * projectFiles()
 *   .inFolder('services')
 *   .should()
 *   .adhereTo(
 *     (fileInfo) => fileInfo.exports.includes('default'),
 *     'Service files must have default export'
 *   )
 *   .check();
 *
 * // Custom rule: files should not exceed certain complexity
 * projectFiles()
 *   .matching(/.*\.ts$/)
 *   .should()
 *   .adhereTo(
 *     (fileInfo) => fileInfo.content.split('\n').length < 100,
 *     'Files should not exceed 100 lines'
 *   )
 *   .check();
 * ```
 */
export class CustomFileCheckableCondition extends ArchRule implements Checkable {
	constructor(
		readonly tsConfigFilePath?: string,
		readonly condition?: CustomFileCondition,
		readonly message?: string,
		readonly filters?: Filter[],
		readonly isNegated?: boolean
	) {
		super();
	}

	protected describeRule(): string {
		const verb = this.isNegated ? 'should not adhere to' : 'should adhere to';
		const condition = this.message ? `'${this.message}'` : 'a custom condition';
		return `${describeSelection('files', this.filters ?? [])} ${verb} ${condition}`;
	}

	protected compiledPatterns(): CompiledPattern[] {
		return compiledGlobs(this.filters ?? []);
	}

	protected projectRoot(): string | undefined {
		return projectRootOf(this.tsConfigFilePath);
	}

	/**
	 * Executes the custom file condition check.
	 *
	 * For each file matching the preconditions, the custom condition function
	 * is called with a FileInfo object. If the function returns false for any file,
	 * a violation is generated with the specified message.
	 *
	 * @param options Optional check options including allowEmptyTests and logging
	 * @returns Promise<Violation[]> Array of violations where custom condition failed
	 */
	public async check(options?: CheckOptions): Promise<Violation[]> {
		if (!this.condition) {
			return [];
		}

		const ruleName = `Custom file condition: ${this.message || 'Custom rule'}`;

		sharedLogger.startCheck(ruleName, options?.logging);
		sharedLogger.logProgress(
			'Extracting project graph for custom file analysis...',
			options?.logging
		);

		const graph = await extractGraph(this.tsConfigFilePath, options);
		const projectedNodes = projectToNodes(graph);

		sharedLogger.logProgress(
			`Applying custom condition to ${projectedNodes.length} files`,
			options?.logging
		);
		projectedNodes.forEach((node) =>
			sharedLogger.info(options?.logging, `Found file: ${node.label}`)
		);

		sharedLogger.info(options?.logging, 'Filters:', this.filters || []);
		sharedLogger.info(options?.logging, 'Condition:', this.condition);

		const violations = gatherCustomFileViolations(
			projectedNodes,
			this.filters || [],
			this.condition,
			this.message || 'Custom file condition failed',
			this.isNegated || false,
			options,
			this.projectRoot()
		);

		// Log violations if logging is enabled
		violations.forEach((violation) => {
			sharedLogger.logViolation(
				`Custom condition violation: ${JSON.stringify(violation)}`,
				options?.logging
			);
		});

		sharedLogger.endCheck(ruleName, violations.length, options?.logging);
		return violations;
	}
}
