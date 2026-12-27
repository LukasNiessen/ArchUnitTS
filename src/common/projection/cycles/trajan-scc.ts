import { NumberEdge } from './model';

/**
 * Tarjan's algorithm for the strongly connected components of a directed graph.
 *
 * Returns, per component, the edges between its nodes (in input order); components
 * without such edges (a single node without a self-loop) are left out. Components come
 * in the order Tarjan's algorithm completes them, visiting nodes in the order they first
 * appear in the edges. The depth-first search uses an explicit stack, so long dependency
 * chains cannot overflow the call stack.
 */
export class TrajanSCC {
	public findStronglyConnectedComponents(edges: NumberEdge[]): Array<NumberEdge[]> {
		const neighbours = new Map<number, number[]>();
		const addNode = (node: number): number[] => {
			let list = neighbours.get(node);
			if (!list) {
				list = [];
				neighbours.set(node, list);
			}
			return list;
		};
		for (const edge of edges) {
			const list = addNode(edge.from);
			if (!list.includes(edge.to)) {
				list.push(edge.to);
			}
			addNode(edge.to);
		}

		const index = new Map<number, number>();
		const lowlink = new Map<number, number>();
		const componentOf = new Map<number, number>();
		const stack: number[] = [];
		const onStack = new Set<number>();
		let componentCount = 0;

		const open = (node: number): void => {
			index.set(node, index.size);
			lowlink.set(node, index.get(node) as number);
			stack.push(node);
			onStack.add(node);
		};

		for (const root of neighbours.keys()) {
			if (index.has(root)) {
				continue;
			}
			open(root);
			const frames: { node: number; next: number }[] = [{ node: root, next: 0 }];

			while (frames.length > 0) {
				const frame = frames[frames.length - 1];
				const out = neighbours.get(frame.node) as number[];

				if (frame.next < out.length) {
					const neighbour = out[frame.next++];
					if (!index.has(neighbour)) {
						open(neighbour);
						frames.push({ node: neighbour, next: 0 });
					} else if (onStack.has(neighbour)) {
						lowlink.set(
							frame.node,
							Math.min(
								lowlink.get(frame.node) as number,
								index.get(neighbour) as number
							)
						);
					}
					continue;
				}

				frames.pop();
				if (lowlink.get(frame.node) === index.get(frame.node)) {
					let member: number;
					do {
						member = stack.pop() as number;
						onStack.delete(member);
						componentOf.set(member, componentCount);
					} while (member !== frame.node);
					componentCount++;
				}
				if (frames.length > 0) {
					const parent = frames[frames.length - 1].node;
					lowlink.set(
						parent,
						Math.min(
							lowlink.get(parent) as number,
							lowlink.get(frame.node) as number
						)
					);
				}
			}
		}

		const components: Array<NumberEdge[]> = Array.from(
			{ length: componentCount },
			() => []
		);
		for (const edge of edges) {
			const component = componentOf.get(edge.from);
			if (component !== undefined && component === componentOf.get(edge.to)) {
				components[component].push(edge);
			}
		}
		return components.filter((component) => component.length > 0);
	}
}
