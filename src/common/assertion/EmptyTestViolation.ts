import { Violation } from './violation';
import { ProjectedEdge } from '../projection/project-edges';
import { Filter } from '../type';
import { writtenPatterns } from '../regex-factory';

/**
 * What the patterns of an empty test were meant to select:
 * - `files`: the files the rule checks
 * - `classes`: the classes the rule checks
 * - `filesWithClasses`: the files the rule checks, which only counts files that declare a class
 * - `filesWithTypes`: the files the rule checks, which only counts files that declare a
 *   class or an interface
 * - `dependencies`: the files the checked files' dependencies point to
 */
export type EmptyTestSelection =
	'files' | 'classes' | 'filesWithClasses' | 'filesWithTypes' | 'dependencies';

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
		default:
			return {
				singular: 'file',
				plural: 'files',
				role: 'the files this rule checks',
			};
	}
};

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

	constructor(
		filters: (Filter | string)[],
		customMessage?: string,
		isNegated = false,
		selection: EmptyTestSelection = 'files'
	) {
		this.filters = filters;
		this.selection = selection;
		this.isNegated = isNegated;

		const { singular, plural, role } = describeEmptySelection(selection);
		this.message =
			customMessage ||
			(filters.length > 0
				? `No ${singular} matches ${writtenPatterns(filters)} (${role}), so this rule checks nothing`
				: `This rule found no ${plural} to check, so it checks nothing`);
	}
}
