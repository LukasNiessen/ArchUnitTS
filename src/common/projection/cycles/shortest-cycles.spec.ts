import { calculateShortestCycles } from './shortest-cycles';
import { JohnsonsAPSP } from './johnsons-apsp';
import { NumberEdge } from './model';

const edge = (from: number, to: number): NumberEdge => ({ from, to });

/** A cycle written as its nodes, e.g. [1, 2, 3] for 1 → 2 → 3 → 1. */
const cycle = (...nodes: number[]): NumberEdge[] =>
	nodes.map((node, i) => edge(node, nodes[(i + 1) % nodes.length]));

describe('calculateShortestCycles', () => {
	it.each([
		[[]],
		[[edge(0, 1), edge(1, 2)]],
		[[edge(0, 1), edge(2, 3)]],
		[[edge(0, 0)]],
	])('finds no cycle in %j', (edges) => {
		expect(calculateShortestCycles(edges)).toEqual([]);
	});

	it('finds a cycle of two', () => {
		expect(calculateShortestCycles([edge(0, 1), edge(1, 0)])).toEqual([cycle(0, 1)]);
	});

	it('lists the shortest cycle through each node, each once, shortest first', () => {
		// The graph of the Johnson test: it has five simple cycles.
		const edges = [
			edge(1, 2),
			edge(1, 5),
			edge(2, 3),
			edge(3, 1),
			edge(3, 2),
			edge(3, 4),
			edge(3, 6),
			edge(4, 5),
			edge(5, 2),
			edge(6, 4),
		];

		// Through 1: 1-2-3, 2: 2-3, 3: 2-3 again, 5: 1-5-2-3, 4: 2-3-4-5, 6: 2-3-6-4-5
		expect(calculateShortestCycles(edges)).toEqual([
			cycle(2, 3),
			cycle(1, 2, 3),
			cycle(1, 5, 2, 3),
			cycle(2, 3, 4, 5),
			cycle(2, 3, 6, 4, 5),
		]);
	});

	it('passes through every node that is on a cycle', () => {
		const edges = [
			edge(1, 2),
			edge(1, 5),
			edge(2, 3),
			edge(3, 1),
			edge(3, 2),
			edge(3, 4),
			edge(3, 6),
			edge(4, 5),
			edge(5, 2),
			edge(6, 4),
			edge(7, 1),
		];

		const nodesOnListedCycles = new Set(
			calculateShortestCycles(edges).flatMap((c) => c.map((e) => e.from))
		);

		expect([...nodesOnListedCycles].sort()).toEqual([1, 2, 3, 4, 5, 6]);
	});

	it('handles separate groups of cycles', () => {
		const edges = [edge(0, 1), edge(1, 0), edge(2, 3), edge(3, 4), edge(4, 2)];

		expect(calculateShortestCycles(edges)).toEqual([cycle(0, 1), cycle(2, 3, 4)]);
	});

	it('stays small where the number of simple cycles explodes', () => {
		// A barrel (node 0) re-exports 12 modules that import the barrel and each other:
		// far more than a million simple cycles. Each module's shortest cycle is the
		// import of its own barrel.
		const modules = Array.from({ length: 12 }, (_, i) => i + 1);
		const edges = [
			...modules.flatMap((m) => [edge(0, m), edge(m, 0)]),
			...modules.flatMap((a) =>
				modules.filter((b) => b !== a).map((b) => edge(a, b))
			),
		];

		expect(calculateShortestCycles(edges)).toEqual(modules.map((m) => cycle(0, m)));
	});

	it('handles long cycles without running out of stack', () => {
		const length = 20000;
		const edges = Array.from({ length }, (_, i) => edge(i, (i + 1) % length));

		const cycles = calculateShortestCycles(edges);

		expect(cycles).toHaveLength(1);
		expect(cycles[0]).toHaveLength(length);
	});
});

describe('JohnsonsAPSP on graphs that used to break it', () => {
	it('finds all simple cycles of a dense graph', () => {
		// Complete graph on 5 nodes: sum over k=2..5 of C(5,k)·(k-1)! = 10 + 20 + 30 + 24
		const nodes = [0, 1, 2, 3, 4];
		const edges = nodes.flatMap((a) =>
			nodes.filter((b) => b !== a).map((b) => edge(a, b))
		);

		expect(new JohnsonsAPSP().findSimpleCycles(edges)).toHaveLength(84);
	});

	it('finds a long cycle without running out of stack', () => {
		const length = 20000;
		const edges = Array.from({ length }, (_, i) => edge(i, (i + 1) % length));

		const cycles = new JohnsonsAPSP().findSimpleCycles(edges);

		expect(cycles).toHaveLength(1);
		expect(cycles[0]).toHaveLength(length);
	});
});
