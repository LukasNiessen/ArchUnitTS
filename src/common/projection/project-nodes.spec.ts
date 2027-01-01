import { ProjectedNode, ProjectionOptions, projectToNodes } from './project-nodes';
import { Edge } from '../extraction/graph';

let nextLine = 1;
/** Each edge gets its own line, so equal-looking edges still tell apart in toEqual. */
const edge = (source: string, target: string, external = false): Edge => ({
	source,
	target,
	external,
	importKinds: [],
	line: nextLine++,
});

/** The implementation up to 2.6.0, which filtered the whole graph for every file. */
const projectToNodesByFiltering = (
	graph: Edge[],
	options: ProjectionOptions = {}
): ProjectedNode[] => {
	const filteredGraph = options.includeExternals
		? graph
		: graph.filter((e) => !e.external);
	const uniqueFiles = new Set([
		...filteredGraph.map((e) => e.target),
		...filteredGraph.map((e) => e.source),
	]);
	return Array.from(uniqueFiles).map((fileName) => ({
		label: fileName,
		incoming: filteredGraph.filter((e) => e.target === fileName),
		outgoing: filteredGraph.filter((e) => e.source === fileName),
	}));
};

/** A small deterministic pseudo-random generator (mulberry32), so failures reproduce. */
const random = (seed: number) => {
	let state = seed;
	return (below: number): number => {
		state = (state + 0x6d2b79f5) | 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * below);
	};
};

describe('projectToNodes', () => {
	it('lists each file once with its incoming and outgoing edges in graph order', () => {
		const graph = [edge('a', 'b'), edge('c', 'b'), edge('b', 'a'), edge('a', 'a')];

		expect(projectToNodes(graph)).toEqual([
			{ label: 'b', incoming: [graph[0], graph[1]], outgoing: [graph[2]] },
			{
				label: 'a',
				incoming: [graph[2], graph[3]],
				outgoing: [graph[0], graph[3]],
			},
			{ label: 'c', incoming: [], outgoing: [graph[1]] },
		]);
	});

	it('leaves out external edges unless asked to include them', () => {
		const graph = [edge('a', 'b'), edge('a', 'lodash', true)];

		expect(projectToNodes(graph).map((node) => node.label)).toEqual(['b', 'a']);
		expect(
			projectToNodes(graph, { includeExternals: true }).map((node) => node.label)
		).toEqual(['b', 'lodash', 'a']);
	});

	it('returns nothing for an empty graph', () => {
		expect(projectToNodes([])).toEqual([]);
	});

	it.each([1, 2, 3, 4, 5, 6, 7, 8])(
		'gives the same result as filtering the graph for every file (seed %i)',
		(seed) => {
			const next = random(seed);
			const graph = Array.from({ length: 300 }, () =>
				edge(`src/file-${next(40)}.ts`, `src/file-${next(40)}.ts`, next(5) === 0)
			);

			for (const options of [{}, { includeExternals: true }]) {
				expect(projectToNodes(graph, options)).toEqual(
					projectToNodesByFiltering(graph, options)
				);
			}
		}
	);

	it('projects 10,000 files with 100,000 edges in linear time', () => {
		// Filtering the whole graph for each file took about 16 s here; vscode has 12,000
		// files and 173,000 edges.
		const files = 10_000;
		const graph: Edge[] = [];
		for (let file = 0; file < files; file++) {
			for (let i = 0; i < 10; i++) {
				graph.push(
					edge(
						`src/file-${file}.ts`,
						`src/file-${(file + 1 + i * 7) % files}.ts`
					)
				);
			}
		}

		const start = performance.now();
		const nodes = projectToNodes(graph);
		const elapsedMs = performance.now() - start;

		expect(nodes).toHaveLength(files);
		expect(nodes.every((node) => node.incoming.length === 10)).toBe(true);
		expect(elapsedMs).toBeLessThan(2000);
	});
});
