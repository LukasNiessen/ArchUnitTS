import { ProjectedEdge } from '../../common/projection/project-edges';
import { projectShortestCycles } from '../../common/projection/project-cycles';
import { Violation } from '../../common/assertion/violation';
import { sharedLogger } from '../../common/util/logger';
import { CheckOptions } from '../../common/fluentapi/checkable';
import { EmptyTestViolation } from '../../common/assertion/EmptyTestViolation';
import { Filter } from '../../common/type';
import { matchesAllPatterns } from '../../common/pattern-matching';

export class ViolatingCycle implements Violation {
	public cycle: ProjectedEdge[];

	constructor(cycle: ProjectedEdge[]) {
		this.cycle = cycle;
	}
}

export const gatherCycleViolations = (
	projectedEdges: ProjectedEdge[],
	preconditionFilters: Filter[],
	options?: CheckOptions
): (ViolatingCycle | EmptyTestViolation)[] => {
	// Check for empty test if no edges match preconditions
	/**
	 * Important note. Empty checks are a very difficult topic for cycle free checks.
	 *
	 * Example: folder A has one file, but that file has only one dependency to folder B.
	 * So when we say .inFolder("A").should().haveNoCycles() we don't want to consider the file
	 * since we want to check for cycles inside of folder A only. But if we report an
	 * EmptyTest error, the users are puzzled as the folder has a file.
	 *
	 * So we go the non ideal way of just checking the unfiltered ones for being empty or not.
	 */
	if (projectedEdges.length === 0 && !options?.allowEmptyTests) {
		return [new EmptyTestViolation(preconditionFilters)];
	}

	const filteredEdges = projectedEdges.filter(
		(edge) =>
			// Exclude self-referencing edges (these are added for completeness but aren't considered cycles here)
			edge.sourceLabel !== edge.targetLabel &&
			matchesAllPatterns(edge.sourceLabel, preconditionFilters) &&
			matchesAllPatterns(edge.targetLabel, preconditionFilters)
	);
	filteredEdges.forEach((edge) =>
		sharedLogger.info(
			options?.logging,
			`Edge under check: From ${edge.sourceLabel} to ${edge.targetLabel}`
		)
	);

	// One violation per distinct shortest cycle through a file: listing every simple
	// cycle could mean hundreds of overlapping cycles (or a very long run) for a few
	// barrel imports, while these still show every file that is on a cycle.
	const projectedCycles = projectShortestCycles(filteredEdges);

	return projectedCycles.map((cycle) => new ViolatingCycle(cycle));
};
