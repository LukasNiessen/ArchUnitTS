import { NumberEdge } from './model';
import { TrajanSCC } from './trajan-scc';

/**
 * For every node that lies on a cycle, the shortest cycle through it, found with a
 * breadth-first search inside the node's strongly connected component. A cycle that
 * several nodes share is listed once. Shorter cycles come first; each cycle starts at
 * its node that appears first in the edges.
 *
 * The number of simple cycles can grow exponentially (barrel files that re-export
 * modules which import the barrel easily produce hundreds), so listing all of them
 * can take very long and buries the few imports that cause them. These cycles stay
 * few (at most one per node) and still pass through every node that is on a cycle.
 */
export function calculateShortestCycles(idEdges: NumberEdge[]): NumberEdge[][] {
	const rank = new Map<number, number>();
	for (const { from, to } of idEdges) {
		if (!rank.has(from)) {
			rank.set(from, rank.size);
		}
		if (!rank.has(to)) {
			rank.set(to, rank.size);
		}
	}
	const rankOf = (node: number): number => rank.get(node) ?? Number.MAX_SAFE_INTEGER;

	const cycles: number[][] = [];
	const listed = new Set<string>();
	for (const component of new TrajanSCC().findStronglyConnectedComponents(idEdges)) {
		const adjacency = new Map<number, number[]>();
		for (const { from, to } of component) {
			if (from === to) {
				continue;
			}
			const neighbours = adjacency.get(from) ?? [];
			if (!neighbours.includes(to)) {
				neighbours.push(to);
			}
			adjacency.set(from, neighbours);
		}

		const nodes = [...adjacency.keys()].sort((a, b) => rankOf(a) - rankOf(b));
		for (const node of nodes) {
			const cycle = shortestCycleThrough(node, adjacency);
			if (!cycle) {
				continue;
			}
			const first = cycle.reduce(
				(best, candidate, i) =>
					rankOf(candidate) < rankOf(cycle[best]) ? i : best,
				0
			);
			const rotated = [...cycle.slice(first), ...cycle.slice(0, first)];
			const key = rotated.join(',');
			if (!listed.has(key)) {
				listed.add(key);
				cycles.push(rotated);
			}
		}
	}

	return cycles
		.sort((a, b) => a.length - b.length || compareRanks(a, b, rankOf))
		.map((cycle) =>
			cycle.map((node, i) => ({ from: node, to: cycle[(i + 1) % cycle.length] }))
		);
}

/** The nodes of the shortest cycle from `start` back to `start`, beginning with `start`. */
const shortestCycleThrough = (
	start: number,
	adjacency: Map<number, number[]>
): number[] | undefined => {
	const previous = new Map<number, number>();
	const queue = [start];
	for (let i = 0; i < queue.length; i++) {
		const node = queue[i];
		for (const next of adjacency.get(node) ?? []) {
			if (next === start) {
				const path = [node];
				for (let step = node; step !== start;) {
					step = previous.get(step) as number;
					path.push(step);
				}
				return path.reverse();
			}
			if (!previous.has(next)) {
				previous.set(next, node);
				queue.push(next);
			}
		}
	}
	return undefined;
};

const compareRanks = (
	a: number[],
	b: number[],
	rankOf: (node: number) => number
): number => {
	for (let i = 0; i < a.length; i++) {
		const difference = rankOf(a[i]) - rankOf(b[i]);
		if (difference !== 0) {
			return difference;
		}
	}
	return 0;
};
