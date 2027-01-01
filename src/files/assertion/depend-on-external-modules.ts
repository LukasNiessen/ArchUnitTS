import path from 'path';
import { Violation } from '../../common/assertion/violation';
import { EmptyTestViolation } from '../../common/assertion/EmptyTestViolation';
import {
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
	 * @param kind which modules the rule is about, see {@link ExternalModuleSelection}
	 * @param packageJson the package.json the rule checked, for the package.json rules;
	 * relative to the project root, like the file in `reference`
	 */
	constructor(
		readonly reference: ExternalModuleReference,
		readonly isNegated: boolean,
		readonly kind: ExternalModuleSelection['kind'] = 'matching',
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
 * Empty tests: the rule checks nothing when no file matches the subject patterns, or,
 * for the package.json rules, when none of the selected files has a package.json. A
 * pattern that matches no module is fine: a package can be forbidden before anyone uses
 * it, and a typo in an allowed pattern shows up as a violation on the import it was
 * meant to allow.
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
		return references
			.filter((reference) => {
				const names = namesOfExternalModule(reference);
				const matches = selection.patterns.some((pattern) =>
					matchesAnyName(names, pattern)
				);
				return isNegated ? matches : !matches;
			})
			.map(
				(reference) =>
					new ViolatingExternalModuleDependency(
						reference,
						isNegated,
						'matching'
					)
			);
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
			? [
					new ViolatingExternalModuleDependency(
						reference,
						isNegated,
						selection.kind,
						path
							.relative(modules.root, manifest.file)
							.split(path.sep)
							.join('/')
					),
				]
			: [];
	});
};
