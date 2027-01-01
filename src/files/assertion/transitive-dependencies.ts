import { Violation } from '../../common/assertion/violation';
import { EmptyTestViolation } from '../../common/assertion/EmptyTestViolation';
import { Edge } from '../../common/extraction/graph';
import { ProjectedEdge } from '../../common/projection/project-edges';
import { matchesAllPatterns } from '../../common/pattern-matching';
import { Filter } from '../../common/type';

/**
 * A selected file that depends on a forbidden file, directly or through other files:
 * the shortest chain from it to the nearest forbidden file.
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
 * files. Each of them is one violation, with the shortest chain to the nearest
 * forbidden file it reaches; violations come in the order of the selected files.
 *
 * A chain ends at the first forbidden file on it. It does not go through another
 * selected file either: when `a.ts` and `b.ts` are both selected and `a.ts → b.ts →
 * db.ts` reaches the forbidden `db.ts`, only `b.ts` is reported. Removing that
 * dependency fixes `a.ts` too, and `a.ts` is still reported for chains of its own. A
 * chain starts with a dependency of the selected file, so a selected file that is
 * forbidden too is reported for the other forbidden files it reaches, not for itself.
 * Of several shortest chains, the one to the forbidden file that comes first by path
 * is reported.
 *
 * The time grows with the size of the graph, not with the number of selected files
 * times it: one search from all forbidden files at once finds the nearest forbidden
 * files of every file.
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
	// By path, so that the same code always gives the same chains
	for (const dependents of incoming.values()) {
		dependents.sort();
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

	const selected = new Set(sources);
	const nearest = nearestForbiddenFiles(forbidden, selected, incoming);
	const violations: ViolatingTransitiveDependency[] = [];
	for (const source of sources) {
		// The chain starts with a dependency of the selected file itself
		let best: { first: string; reach: Reach } | undefined;
		for (const first of outgoing.get(source)?.keys() ?? []) {
			// None for a selected file that is not forbidden: it is reported itself
			const reach = nearest.get(first)?.find((known) => known.end !== source);
			if (
				reach !== undefined &&
				(best === undefined || isCloser(reach, first, best))
			) {
				best = { first, reach };
			}
		}
		if (best !== undefined) {
			violations.push(
				new ViolatingTransitiveDependency(
					chainOf(source, best.first, best.reach, nearest, outgoing)
				)
			);
		}
	}
	return violations;
};

/** A forbidden file that a file leads to. */
type Reach = {
	/** The forbidden file */
	end: string;
	/** The number of dependencies from the file to the forbidden one */
	steps: number;
	/** The next file on the way, none for the forbidden file itself */
	next?: string;
};

/**
 * The nearest forbidden files of every file that leads to one through files that are
 * neither selected nor forbidden, as a chain does: one breadth-first search from all
 * forbidden files at once, against the direction of the dependencies.
 *
 * A file keeps its two nearest forbidden files, as a selected file that is forbidden too
 * needs the nearest one other than itself. The forbidden files start in the order of
 * their paths, so of several that are equally near, the first by path is found first.
 */
const nearestForbiddenFiles = (
	forbidden: ReadonlySet<string>,
	selected: ReadonlySet<string>,
	incoming: ReadonlyMap<string, string[]>
): Map<string, Reach[]> => {
	const nearest = new Map<string, Reach[]>();
	const queue: [string, Reach][] = [];
	for (const file of [...forbidden].sort()) {
		const reach: Reach = { end: file, steps: 0 };
		nearest.set(file, [reach]);
		queue.push([file, reach]);
	}
	for (let index = 0; index < queue.length; index++) {
		const [file, reach] = queue[index];
		for (const dependent of incoming.get(file) ?? []) {
			if (selected.has(dependent) || forbidden.has(dependent)) {
				continue;
			}
			const reaches = nearest.get(dependent) ?? [];
			if (
				reaches.length === 2 ||
				reaches.some((known) => known.end === reach.end)
			) {
				continue;
			}
			const found: Reach = { end: reach.end, steps: reach.steps + 1, next: file };
			reaches.push(found);
			nearest.set(dependent, reaches);
			queue.push([dependent, found]);
		}
	}
	return nearest;
};

/**
 * Whether a chain that starts with `first` is better than the best one so far: shorter,
 * or as short and to a forbidden file that comes first by path, or to the same one with
 * a first step that comes first by path.
 */
const isCloser = (
	reach: Reach,
	first: string,
	best: { first: string; reach: Reach }
): boolean =>
	reach.steps !== best.reach.steps
		? reach.steps < best.reach.steps
		: reach.end !== best.reach.end
			? reach.end < best.reach.end
			: first < best.first;

const chainOf = (
	source: string,
	first: string,
	reach: Reach,
	nearest: ReadonlyMap<string, Reach[]>,
	outgoing: ReadonlyMap<string, ReadonlyMap<string, Edge[]>>
): ProjectedEdge[] => {
	const step = (from: string, to: string): ProjectedEdge => ({
		sourceLabel: from,
		targetLabel: to,
		cumulatedEdges: outgoing.get(from)?.get(to) ?? [],
	});
	const chain = [step(source, first)];
	let file = first;
	let at: Reach = reach;
	while (at.next !== undefined) {
		const next: string = at.next;
		const end: string = at.end;
		chain.push(step(file, next));
		file = next;
		// Every file on the way keeps the forbidden file that it leads to
		at = nearest.get(next)?.find((known) => known.end === end) as Reach;
	}
	return chain;
};
