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
	// The test is empty when no file matches the filters. A matching file counts even
	// if none of its dependencies stays inside the selection: `inFolder('A')` checks
	// folder A for cycles, also when its files only depend on folder B. Every file has
	// an edge to itself in the graph, so files without dependencies are found too.
	if (
		!options?.allowEmptyTests &&
		!projectedEdges.some(
			(edge) =>
				matchesAllPatterns(edge.sourceLabel, preconditionFilters) ||
				matchesAllPatterns(edge.targetLabel, preconditionFilters)
		)
	) {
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
