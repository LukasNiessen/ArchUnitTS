import path from 'path';
import { Violation } from '../../common/assertion/violation';
import { EmptyTestViolation } from '../../common/assertion/EmptyTestViolation';
import {
	builtinModuleNames,
	ExternalModuleReference,
	ExternalModules,
	namesOfExternalModule,
} from '../../common/extraction/external-modules';
import {
	PackageManifest,
	PackageManifests,
	typesPackageOf,
} from '../../common/extraction/package-manifests';
import { matchesAllPatterns, matchesPattern } from '../../common/pattern-matching';
import { Filter } from '../../common/type';

/**
 * Which external modules a rule is about:
 * - `matching`: the modules that match one of the patterns
 * - `devDependencies`: the packages that the file's package.json only lists in
 *   `devDependencies`
 * - `undeclared`: the packages that the file's package.json does not list at all
 */
export type ExternalModuleSelection =
	| { kind: 'matching'; patterns: Filter[] }
	| { kind: 'devDependencies' }
	| { kind: 'undeclared' };

/**
 * A file that uses an external module it should not use.
 */
export class ViolatingExternalModuleDependency implements Violation {
	/**
	 * @param reference where the file uses the module
	 * @param isNegated whether the rule forbids modules (`shouldNot()`) rather than
	 * allowing only some (`should()`)
	 * @param packageJson the package.json the rule checked, for the package.json rules
	 */
	constructor(
		readonly reference: ExternalModuleReference,
		readonly isNegated: boolean,
		readonly packageJson?: string
	) {}
}

const matchesAnyName = (names: string[], filter: Filter): boolean =>
	names.some((name) => matchesPattern(name, filter));

/** Whether a package.json lets a file use a package, as a rule of the given kind sees it. */
const violatesManifest = (
	reference: ExternalModuleReference,
	manifest: PackageManifest,
	kind: 'devDependencies' | 'undeclared'
): boolean => {
	if (reference.builtin || reference.module === manifest.name) {
		return false;
	}
	const atRunTime = manifest.dependencies.has(reference.module);
	if (kind === 'devDependencies') {
		// Types are erased, so using a devDependency only for its types is fine
		return (
			!reference.typeOnly &&
			!atRunTime &&
			manifest.devDependencies.has(reference.module)
		);
	}
	const declared = (name: string): boolean =>
		manifest.dependencies.has(name) || manifest.devDependencies.has(name);
	return (
		!declared(reference.module) &&
		!(reference.typeOnly && declared(typesPackageOf(reference.module)))
	);
};

/**
 * Checks the external modules (npm packages, workspace packages used by name, and
 * Node.js built-ins) that the selected files use.
 *
 * With a list of patterns, `shouldNot()` forbids the modules that match one of them and
 * `should()` allows only those. The package.json rules check each file against the
 * package.json closest to it.
 *
 * Empty tests: the rule checks nothing when no file matches the subject patterns, when
 * a pattern matches no module that the project uses, declares or has built in, or, for
 * the package.json rules, when none of the selected files has a package.json.
 *
 * @param files all files of the project, as labelled in the graph
 */
export const gatherExternalModuleViolations = (
	files: readonly string[],
	modules: ExternalModules,
	subjectFilters: Filter[],
	selection: ExternalModuleSelection,
	isNegated: boolean,
	allowEmptyTests: boolean = false
): (ViolatingExternalModuleDependency | EmptyTestViolation)[] => {
	const subjects = new Set(
		files.filter((file) => matchesAllPatterns(file, subjectFilters))
	);
	if (subjects.size === 0 && !allowEmptyTests) {
		return [new EmptyTestViolation(subjectFilters)];
	}
	const references = modules.references.filter((reference) =>
		subjects.has(reference.source)
	);
	const manifests = new PackageManifests();
	const manifestOf = (file: string): PackageManifest | undefined =>
		manifests.of(path.resolve(modules.root, file));

	if (selection.kind === 'matching') {
		const empty: EmptyTestViolation[] = [];
		if (!allowEmptyTests) {
			const known = [
				...modules.references.flatMap(namesOfExternalModule),
				...files.flatMap((file) => {
					const manifest = manifestOf(file);
					return manifest
						? [...manifest.dependencies, ...manifest.devDependencies]
						: [];
				}),
				...builtinModuleNames(),
			];
			const knownNames = [...new Set(known)];
			const unknown = selection.patterns.filter(
				(pattern) => !knownNames.some((name) => matchesPattern(name, pattern))
			);
			if (unknown.length > 0) {
				empty.push(
					new EmptyTestViolation(unknown, undefined, false, 'externalModules')
				);
			}
		}
		const violations = references
			.filter((reference) => {
				const names = namesOfExternalModule(reference);
				const matches = selection.patterns.some((pattern) =>
					matchesAnyName(names, pattern)
				);
				return isNegated ? matches : !matches;
			})
			.map(
				(reference) => new ViolatingExternalModuleDependency(reference, isNegated)
			);
		return [...empty, ...violations];
	}

	if (
		!allowEmptyTests &&
		![...subjects].some((file) => manifestOf(file) !== undefined)
	) {
		return [
			new EmptyTestViolation(
				subjectFilters,
				undefined,
				false,
				'filesWithPackageJson'
			),
		];
	}
	return references.flatMap((reference) => {
		const manifest = manifestOf(reference.source);
		return manifest !== undefined &&
			violatesManifest(reference, manifest, selection.kind)
			? [new ViolatingExternalModuleDependency(reference, isNegated, manifest.file)]
			: [];
	});
};
