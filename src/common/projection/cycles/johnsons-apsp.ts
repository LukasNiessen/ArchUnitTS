import { NumberEdge } from './model';

/**
 * Finds all simple cycles of a directed graph with Johnson's algorithm
 * (D. B. Johnson, "Finding all the elementary circuits of a directed graph", 1975).
 *
 * Cycles are found per start node, in the order in which nodes first appear in the
 * edges; each start node is removed from the graph once its cycles are found. Both the
 * search and the unblocking use explicit stacks instead of recursion, so long paths
 * cannot overflow the call stack. See also: https://www.youtube.com/watch?v=johyrWospv0
 */
export class JohnsonsAPSP {
	public findSimpleCycles(edges: NumberEdge[]): Array<NumberEdge[]> {
		const adjacency = new Map<number, number[]>();
		const addNode = (node: number): number[] => {
			let neighbours = adjacency.get(node);
			if (!neighbours) {
				neighbours = [];
				adjacency.set(node, neighbours);
			}
			return neighbours;
		};
		for (const edge of edges) {
			const neighbours = addNode(edge.from);
			addNode(edge.to);
			if (!neighbours.includes(edge.to)) {
				neighbours.push(edge.to);
			}
		}

		const cycles: Array<NumberEdge[]> = [];
		const removed = new Set<number>();
		for (const start of adjacency.keys()) {
			this.collectCyclesThrough(start, adjacency, removed, cycles);
			removed.add(start);
		}
		return cycles;
	}

	/**
	 * Johnson's `circuit(start)`: every simple cycle through `start` that avoids the
	 * removed nodes.
	 */
	private collectCyclesThrough(
		start: number,
		adjacency: Map<number, number[]>,
		removed: Set<number>,
		cycles: Array<NumberEdge[]>
	): void {
		const blocked = new Set<number>([start]);
		// blockedBy.get(w): the nodes to unblock once w is unblocked (Johnson's B lists)
		const blockedBy = new Map<number, Set<number>>();
		const path: number[] = [start];
		const frames: { node: number; next: number; foundCycle: boolean }[] = [
			{ node: start, next: 0, foundCycle: false },
		];

		const unblock = (node: number): void => {
			const pending = [node];
			for (
				let current = pending.pop();
				current !== undefined;
				current = pending.pop()
			) {
				if (!blocked.delete(current)) {
					continue;
				}
				const waiting = blockedBy.get(current);
				if (waiting) {
					blockedBy.delete(current);
					waiting.forEach((other) => pending.push(other));
				}
			}
		};

		while (frames.length > 0) {
			const frame = frames[frames.length - 1];
			const neighbours = adjacency.get(frame.node) ?? [];

			if (frame.next < neighbours.length) {
				const neighbour = neighbours[frame.next++];
				if (removed.has(neighbour)) {
					continue;
				}
				if (neighbour === start) {
					cycles.push(this.toCycle(path));
					frame.foundCycle = true;
				} else if (!blocked.has(neighbour)) {
					blocked.add(neighbour);
					path.push(neighbour);
					frames.push({ node: neighbour, next: 0, foundCycle: false });
				}
				continue;
			}

			// All neighbours of frame.node are explored.
			frames.pop();
			path.pop();
			if (frame.foundCycle) {
				unblock(frame.node);
				if (frames.length > 0) {
					frames[frames.length - 1].foundCycle = true;
				}
			} else {
				for (const neighbour of neighbours) {
					if (removed.has(neighbour)) {
						continue;
					}
					let waiting = blockedBy.get(neighbour);
					if (!waiting) {
						waiting = new Set<number>();
						blockedBy.set(neighbour, waiting);
					}
					waiting.add(frame.node);
				}
			}
		}
	}

	/** The edges of the cycle that runs along `path` and back to its first node. */
	private toCycle(path: number[]): NumberEdge[] {
		return path.map((node, i) => ({
			from: node,
			to: path[(i + 1) % path.length],
		}));
	}
}
