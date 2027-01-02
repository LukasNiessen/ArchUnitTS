import { UserError } from '../../common/error/errors';
import { Violation } from '../../common/assertion/violation';
import { ProjectedEdge } from '../../common/projection/project-edges';
import { EmptyTestViolation } from '../../common/assertion/EmptyTestViolation';
import { matchesAllPatterns } from '../../common/pattern-matching';
import { Filter } from '../../common/type';

export class ViolatingFileDependency implements Violation {
	public dependency: ProjectedEdge;
	public isNegated: boolean;

	constructor(dependency: ProjectedEdge, isNegated: boolean = false) {
		this.dependency = dependency;
		this.isNegated = isNegated;
	}
}

export const gatherDependOnFileViolations = (
	projectedEdges: ProjectedEdge[],
	objectPatterns: Filter[],
	subjectPatterns: Filter[],
	isNegated: boolean,
	allowEmptyTests: boolean = false
): (ViolatingFileDependency | EmptyTestViolation)[] => {
	if (objectPatterns.length === 0 && subjectPatterns.length === 0) {
		throw new UserError('object and subject patterns must be set');
	}

	// empty check
	const edgesInSource = projectedEdges.filter((edge) =>
		matchesAllPatterns(edge.sourceLabel, objectPatterns)
	);
	if (edgesInSource.length === 0 && !allowEmptyTests) {
		return [new EmptyTestViolation(objectPatterns)];
	}

	const edgesInTarget = projectedEdges.filter((edge) =>
		matchesAllPatterns(edge.targetLabel, subjectPatterns)
	);
	if (edgesInTarget.length === 0 && !allowEmptyTests) {
		return [
			new EmptyTestViolation(subjectPatterns, undefined, false, 'dependencies'),
		];
	}

	// Sets, not Array.includes: that searched both lists for every edge of the graph.
	const isInSource = new Set(edgesInSource);
	const isInTarget = new Set(edgesInTarget);
	const violatingEdgesFilter = isNegated
		? (edge: ProjectedEdge) => {
				// The graph gives every file an edge to itself so a file with no
				// imports is still in it. That edge is not an import, so a
				// shouldNot() whose source and target both contain the file
				// must not report the file as depending on itself.
				if (edge.sourceLabel === edge.targetLabel) {
					return false;
				}
				return isInSource.has(edge) && isInTarget.has(edge);
			}
		: (edge: ProjectedEdge) => {
				return !isInSource.has(edge) || !isInTarget.has(edge);
			};

	return projectedEdges
		.filter(violatingEdgesFilter)
		.map((edge) => new ViolatingFileDependency(edge, isNegated));
};
