import { Violation } from '../../common/assertion/violation';
import { EmptyTestViolation } from '../../common/assertion/EmptyTestViolation';
import { Edge } from '../../common/extraction/graph';
import { ProjectedEdge } from '../../common/projection/project-edges';
import { matchesAllPatterns } from '../../common/pattern-matching';
import { Filter } from '../../common/type';

/**
 * A selected file that depends on a forbidden file through a chain of other files.
 */
export class ViolatingTransitiveDependency implements Violation {
	/**
	 * @param chain the dependencies from the selected file to the forbidden one, in
	 * order; one when the file depends on it directly
	 */
	constructor(
		readonly chain: ProjectedEdge[],
		readonly isNegated: boolean = true
	) {}

	/** The selected file. */
	public get source(): string {
		return this.chain[0].sourceLabel;
	}

	/** The forbidden file. */
	public get target(): string {
		return this.chain[this.chain.length - 1].targetLabel;
	}
}

/**
 * Finds the selected files that depend on a forbidden file, directly or through other
 * files, with the shortest chain to each forbidden file they reach.
 *
 * A chain ends at the first forbidden file on it. It does not go through another
 * selected file either: when `a.ts` and `b.ts` are both selected and `a.ts → b.ts →
 * x.ts` reaches the forbidden `x.ts`, only `b.ts` is reported. Removing that
 * dependency fixes `a.ts` too, and `a.ts` is still reported for chains of its own.
 *
 * @param graph the dependency graph, with an edge from every project file to itself
 * @param subjectFilters the files that should not depend on the forbidden ones
 * @param targetFilters the forbidden files
 */
export const gatherTransitiveDependencyViolations = (
	graph: readonly Edge[],
	subjectFilters: Filter[],
	targetFilters: Filter[],
	allowEmptyTests: boolean = false
): (ViolatingTransitiveDependency | EmptyTestViolation)[] => {
	const files = new Set<string>();
	// The imports from one file to another, grouped per pair of files
	const outgoing = new Map<string, Map<string, Edge[]>>();
	const incoming = new Map<string, string[]>();
	for (const edge of graph) {
		files.add(edge.source);
		files.add(edge.target);
		if (edge.source === edge.target) {
			continue;
		}
		const targets = outgoing.get(edge.source) ?? new Map<string, Edge[]>();
		outgoing.set(edge.source, targets);
		const imports = targets.get(edge.target);
		if (imports) {
			imports.push(edge);
			continue;
		}
		targets.set(edge.target, [edge]);
		const dependents = incoming.get(edge.target);
		if (dependents) {
			dependents.push(edge.source);
		} else {
			incoming.set(edge.target, [edge.source]);
		}
	}

	const sources = [...files]
		.filter((file) => matchesAllPatterns(file, subjectFilters))
		.sort();
	if (sources.length === 0 && !allowEmptyTests) {
		return [new EmptyTestViolation(subjectFilters)];
	}
	const forbidden = new Set(
		[...files].filter((file) => matchesAllPatterns(file, targetFilters))
	);
	if (forbidden.size === 0 && !allowEmptyTests) {
		return [new EmptyTestViolation(targetFilters, undefined, false, 'dependencies')];
	}

	// Only files that lead to a forbidden file are worth visiting
	const leading = new Set(forbidden);
	const pending = [...forbidden];
	for (let file = pending.pop(); file !== undefined; file = pending.pop()) {
		for (const dependent of incoming.get(file) ?? []) {
			if (!leading.has(dependent)) {
				leading.add(dependent);
				pending.push(dependent);
			}
		}
	}

	const selected = new Set(sources);
	const violations: ViolatingTransitiveDependency[] = [];
	for (const source of sources) {
		if (!leading.has(source)) {
			continue;
		}
		// Breadth-first, so that the first chain found to a file is a shortest one
		const previous = new Map<string, string>();
		const queue = [source];
		for (let index = 0; index < queue.length; index++) {
			const file = queue[index];
			for (const target of outgoing.get(file)?.keys() ?? []) {
				if (target === source || previous.has(target) || !leading.has(target)) {
					continue;
				}
				previous.set(target, file);
				if (forbidden.has(target)) {
					violations.push(
						new ViolatingTransitiveDependency(
							chainTo(target, source, previous, outgoing)
						)
					);
				} else if (!selected.has(target)) {
					queue.push(target);
				}
			}
		}
	}
	return violations;
};

const chainTo = (
	target: string,
	source: string,
	previous: Map<string, string>,
	outgoing: Map<string, Map<string, Edge[]>>
): ProjectedEdge[] => {
	const chain: ProjectedEdge[] = [];
	for (let file = target; file !== source;) {
		const before = previous.get(file) as string;
		chain.unshift({
			sourceLabel: before,
			targetLabel: file,
			cumulatedEdges: outgoing.get(before)?.get(file) ?? [],
		});
		file = before;
	}
	return chain;
};
