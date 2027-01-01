import { Violation } from './violation';
import { ProjectedEdge } from '../projection/project-edges';
import { Filter } from '../type';
import { writtenPattern, writtenPatterns } from '../regex-factory';

/**
 * What the patterns of an empty test were meant to select:
 * - `files`: the files the rule checks
 * - `classes`: the classes the rule checks
 * - `filesWithClasses`: the files the rule checks, which only counts files that declare a class
 * - `filesWithTypes`: the files the rule checks, which only counts files that declare a
 *   class or an interface
 * - `dependencies`: the files the checked files' dependencies point to
 * - `slices`: the slices a slice rule names, in `containDependency()` or a diagram
 * - `externalModules`: the npm packages or Node.js built-ins an external module rule
 *   names
 * - `filesWithPackageJson`: the files the rule checks, which only counts files that
 *   belong to a package.json
 */
export type EmptyTestSelection =
	| 'files'
	| 'classes'
	| 'filesWithClasses'
	| 'filesWithTypes'
	| 'dependencies'
	| 'slices'
	| 'externalModules'
	| 'filesWithPackageJson';

/**
 * Selections whose patterns each select on their own, such as slice names: the rule
 * still checks the others when one of them selects nothing.
 */
export const selectsEachPatternOnItsOwn = (selection: EmptyTestSelection): boolean =>
	selection === 'slices' || selection === 'externalModules';

/**
 * The noun and the role of an empty selection, for messages.
 */
export const describeEmptySelection = (
	selection: EmptyTestSelection
): { singular: string; plural: string; role: string } => {
	switch (selection) {
		case 'classes':
			return {
				singular: 'class',
				plural: 'classes',
				role: 'the classes this rule checks',
			};
		case 'filesWithClasses':
			return {
				singular: 'file with a class',
				plural: 'files with classes',
				role: 'the files this rule checks',
			};
		case 'filesWithTypes':
			return {
				singular: 'file with a class or interface',
				plural: 'files with classes or interfaces',
				role: 'the files this rule checks',
			};
		case 'dependencies':
			return {
				singular: 'file',
				plural: 'files',
				role: 'the dependencies this rule targets',
			};
		case 'slices':
			return {
				singular: 'slice',
				plural: 'slices',
				role: 'the slices this rule names',
			};
		case 'externalModules':
			return {
				singular: 'external module',
				plural: 'external modules',
				role: 'the external modules this rule names',
			};
		case 'filesWithPackageJson':
			return {
				singular: 'file with a package.json',
				plural: 'files with a package.json',
				role: 'the files this rule checks',
			};
		default:
			return {
				singular: 'file',
				plural: 'files',
				role: 'the files this rule checks',
			};
	}
};

/**
 * The patterns of an empty test as written. A file or class has to match all of them
 * (`'src/**' and '*.ts'`), while each slice name names a slice of its own
 * (`'aa' or 'bb'`).
 */
export const writtenEmptySelection = (
	filters: readonly (Filter | string)[],
	selection: EmptyTestSelection
): string =>
	selectsEachPatternOnItsOwn(selection)
		? filters.map((filter) => writtenPattern(filter)).join(' or ')
		: writtenPatterns(filters);

/**
 * EmptyTestViolation represents a violation when no files are found that match the preconditions
 * This helps detect tests that don't actually test anything because they match no files
 */
export class EmptyTestViolation implements Violation {
	public filters: (Filter | string)[];
	public message: string;
	public isNegated: boolean;
	public dependency?: ProjectedEdge;
	/** What the empty patterns were meant to select. */
	public selection: EmptyTestSelection;
	/**
	 * What there is to select instead, e.g. the slices of the project when a rule names
	 * a slice that does not exist. Shown with the violation, so a typo is easy to spot.
	 */
	public available?: string[];
	/**
	 * Why the patterns select nothing, when the rule can tell, e.g. a glob given where
	 * only a part of the path is matched. Shown in place of the usual advice.
	 */
	public hint?: string;

	constructor(
		filters: (Filter | string)[],
		customMessage?: string,
		isNegated = false,
		selection: EmptyTestSelection = 'files',
		available?: string[]
	) {
		this.filters = filters;
		this.selection = selection;
		this.isNegated = isNegated;
		if (available !== undefined) {
			this.available = available;
		}

		const { singular, plural, role } = describeEmptySelection(selection);
		const checked = selectsEachPatternOnItsOwn(selection)
			? `checks nothing for ${filters.length === 1 ? 'it' : 'them'}`
			: 'checks nothing';
		this.message =
			customMessage ||
			(filters.length > 0
				? `No ${singular} matches ${writtenEmptySelection(filters, selection)} (${role}), so this rule ${checked}`
				: `This rule found no ${plural} to check, so it checks nothing`);
	}
}
