import { MapFunction, ProjectedEdge, projectEdges } from './project-edges';
import { perEdge, perInternalEdge } from './edge-projections';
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

/** The implementation up to 2.6.0, which searched the projected edges for every edge. */
const projectEdgesBySearching = (graph: Edge[], mapper: MapFunction): ProjectedEdge[] => {
	const builtGraph: ProjectedEdge[] = [];
	for (const e of graph) {
		const mapped = mapper(e);
		if (mapped === undefined) {
			continue;
		}
		const matchingEdge = builtGraph.find(
			(p) =>
				p.sourceLabel === mapped.sourceLabel &&
				p.targetLabel === mapped.targetLabel
		);
		if (matchingEdge) {
			matchingEdge.cumulatedEdges.push(e);
		} else {
			builtGraph.push({ ...mapped, cumulatedEdges: [e] });
		}
	}
	return builtGraph;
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

const randomGraph = (seed: number, files: number, edges: number): Edge[] => {
	const next = random(seed);
	return Array.from({ length: edges }, () =>
		edge(
			`src/folder-${next(4)}/file-${next(files)}.ts`,
			`src/folder-${next(4)}/file-${next(files)}.ts`,
			next(5) === 0
		)
	);
};

const perFolder: MapFunction = (e) => ({
	sourceLabel: e.source.split('/')[1],
	targetLabel: e.target.split('/')[1],
});

describe('projectEdges', () => {
	it('groups edges between the same labels in the order they first appear', () => {
		const graph = [
			edge('a', 'b'),
			edge('a', 'c'),
			edge('a', 'b'),
			edge('b', 'a'),
			edge('a', 'c'),
		];

		const projected = projectEdges(graph, perEdge());

		expect(projected).toEqual([
			{ sourceLabel: 'a', targetLabel: 'b', cumulatedEdges: [graph[0], graph[2]] },
			{ sourceLabel: 'a', targetLabel: 'c', cumulatedEdges: [graph[1], graph[4]] },
			{ sourceLabel: 'b', targetLabel: 'a', cumulatedEdges: [graph[3]] },
		]);
		expect(projected[0].cumulatedEdges[1]).toBe(graph[2]);
	});

	it('leaves out edges the mapper maps to undefined', () => {
		const graph = [edge('a', 'b'), edge('a', 'lodash', true), edge('a', 'b')];

		expect(projectEdges(graph, perInternalEdge())).toEqual([
			{ sourceLabel: 'a', targetLabel: 'b', cumulatedEdges: [graph[0], graph[2]] },
		]);
	});

	it('groups by the labels the mapper returns', () => {
		const graph = [
			edge('src/ui/a.ts', 'src/db/x.ts'),
			edge('src/ui/b.ts', 'src/db/y.ts'),
			edge('src/db/x.ts', 'src/ui/a.ts'),
		];

		expect(projectEdges(graph, perFolder)).toEqual([
			{
				sourceLabel: 'ui',
				targetLabel: 'db',
				cumulatedEdges: [graph[0], graph[1]],
			},
			{ sourceLabel: 'db', targetLabel: 'ui', cumulatedEdges: [graph[2]] },
		]);
	});

	it('returns nothing for an empty graph', () => {
		expect(projectEdges([], perEdge())).toEqual([]);
	});

	it.each([1, 2, 3, 4, 5, 6, 7, 8])(
		'gives the same result as searching the projected edges (seed %i)',
		(seed) => {
			const graph = randomGraph(seed, 20, 300);

			for (const mapper of [perEdge(), perInternalEdge(), perFolder]) {
				expect(projectEdges(graph, mapper)).toEqual(
					projectEdgesBySearching(graph, mapper)
				);
			}
		}
	);

	it('projects a graph with 100,000 distinct dependencies in linear time', () => {
		// 2,000 files with 50 imports each, every pair of files different. Searching the
		// projected edges for each edge took about 18 s for this graph; vscode has 173,000.
		const files = 2000;
		const graph: Edge[] = [];
		for (let file = 0; file < files; file++) {
			for (let i = 0; i < 50; i++) {
				graph.push(
					edge(
						`src/file-${file}.ts`,
						`src/file-${(file + 1 + i * 13) % files}.ts`
					)
				);
			}
		}

		const start = performance.now();
		const projected = projectEdges(graph, perEdge());
		const elapsedMs = performance.now() - start;

		expect(projected).toHaveLength(100_000);
		expect(elapsedMs).toBeLessThan(2000);
	});
});
