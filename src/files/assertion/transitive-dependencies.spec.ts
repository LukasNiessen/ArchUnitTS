import {
	gatherTransitiveDependencyViolations,
	ViolatingTransitiveDependency,
} from './transitive-dependencies';
import { Edge } from '../../common/extraction/graph';
import { RegexFactory } from '../../common/regex-factory';

/** `a > b > c` for the chain a → b → c of each violation. */
const chains = (violations: unknown[]): string[] =>
	violations.map((violation) => {
		const { chain } = violation as ViolatingTransitiveDependency;
		return [chain[0].sourceLabel, ...chain.map((step) => step.targetLabel)].join(
			' > '
		);
	});

/** A graph from `a > b` pairs, with the edge from every file to itself. */
const graph = (...dependencies: string[]): Edge[] => {
	const edges = dependencies.map((dependency): Edge => {
		const [source, target] = dependency.split(' > ');
		return { source, target, external: false, importKinds: [] };
	});
	const files = new Set(edges.flatMap((edge) => [edge.source, edge.target]));
	return [
		...[...files].map((file): Edge => ({
			source: file,
			target: file,
			external: false,
			importKinds: [],
		})),
		...edges,
	];
};

const inPath = (pattern: string | RegExp) => [RegexFactory.pathMatcher(pattern)];

describe('gatherTransitiveDependencyViolations', () => {
	it('reports each selected file once, with the shortest chain to the nearest forbidden file', () => {
		const violations = gatherTransitiveDependencyViolations(
			graph(
				'a > db',
				'a > helper',
				'helper > pool',
				// db comes first by path, but pool is nearer
				'b > x',
				'x > y',
				'y > db',
				'b > z',
				'z > pool'
			),
			inPath(/^(a|b)$/),
			inPath(/^(db|pool)$/)
		);

		expect(chains(violations)).toEqual(['a > db', 'b > z > pool']);
		expect(violations[1]).toBeInstanceOf(ViolatingTransitiveDependency);
		expect((violations[1] as ViolatingTransitiveDependency).source).toBe('b');
		expect((violations[1] as ViolatingTransitiveDependency).target).toBe('pool');
	});

	it('of equally short chains, reports the one to the forbidden file first by path, whatever the order of the edges', () => {
		const dependencies = [
			'c > pool',
			'c > db',
			'd > m2',
			'm2 > db',
			'd > m1',
			'm1 > db',
		];
		const check = (edges: string[]) =>
			chains(
				gatherTransitiveDependencyViolations(
					graph(...edges),
					inPath(/^(c|d)$/),
					inPath(/^(db|pool)$/)
				)
			);

		expect(check(dependencies)).toEqual(['c > db', 'd > m1 > db']);
		expect(check([...dependencies].reverse())).toEqual(['c > db', 'd > m1 > db']);
	});

	it('of equally near forbidden files behind the first step, reports the one first by path, whatever the order of the edges', () => {
		const dependencies = ['d > m', 'm > pool', 'm > db'];
		const check = (edges: string[]) =>
			chains(
				gatherTransitiveDependencyViolations(
					graph(...edges),
					inPath(/^d$/),
					inPath(/^(db|pool)$/)
				)
			);

		expect(check(dependencies)).toEqual(['d > m > db']);
		expect(check([...dependencies].reverse())).toEqual(['d > m > db']);
	});

	it('of equally short ways on from a step, takes the next step first by path, whatever the order of the edges', () => {
		const dependencies = ['d > m', 'm > x2', 'm > x1', 'x2 > db', 'x1 > db'];
		const check = (edges: string[]) =>
			chains(
				gatherTransitiveDependencyViolations(
					graph(...edges),
					inPath(/^d$/),
					inPath(/^db$/)
				)
			);

		expect(check(dependencies)).toEqual(['d > m > x1 > db']);
		expect(check([...dependencies].reverse())).toEqual(['d > m > x1 > db']);
	});

	it('does not go through another selected file, which is reported itself', () => {
		const violations = gatherTransitiveDependencyViolations(
			graph('a > b', 'b > db', 'e > b', 'e > m', 'm > n', 'n > db'),
			inPath(/^(a|b|e)$/),
			inPath('db')
		);

		// a reaches db only through b; e also has a chain of its own
		expect(chains(violations)).toEqual(['b > db', 'e > m > n > db']);
	});

	it('ends a chain at the first forbidden file', () => {
		const violations = gatherTransitiveDependencyViolations(
			graph('a > db', 'db > pool', 'b > m', 'm > db'),
			inPath(/^(a|b)$/),
			inPath(/^(db|pool)$/)
		);

		expect(chains(violations)).toEqual(['a > db', 'b > m > db']);
	});

	it('reports a selected file that is forbidden too for the other forbidden files it reaches, not for itself', () => {
		const selected = inPath(/^src\/a\//);
		const forbidden = inPath(/(^src\/f\/|self$)/);

		const onlyItself = gatherTransitiveDependencyViolations(
			graph('src/a/self > src/m', 'src/m > src/a/self'),
			selected,
			forbidden
		);
		const farther = gatherTransitiveDependencyViolations(
			graph(
				'src/a/self > src/m',
				'src/m > src/a/self',
				'src/m > src/n',
				'src/n > src/f/other'
			),
			selected,
			forbidden
		);

		expect(chains(onlyItself)).toEqual([]);
		expect(chains(farther)).toEqual(['src/a/self > src/m > src/n > src/f/other']);
	});

	it('keeps the imports behind each step', () => {
		const imports = (line: number): Edge => ({
			source: 'a',
			target: 'm',
			external: false,
			importKinds: [],
			specifier: './m',
			line,
			column: 1,
		});
		const violations = gatherTransitiveDependencyViolations(
			[...graph('m > db'), imports(1), imports(7)],
			inPath('a'),
			inPath('db')
		);
		const { chain } = violations[0] as ViolatingTransitiveDependency;

		expect(chain.map((step) => step.cumulatedEdges.map((edge) => edge.line))).toEqual(
			[[1, 7], [undefined]]
		);
	});

	it('takes time in proportion to the graph, not to the selected files times the graph', () => {
		// 3,000 selected files, each importing 10 of 20,000 files that import each other
		// and, one in ten, a forbidden file: about 250,000 edges
		let seed = 42;
		const random = (below: number): number => {
			seed ^= seed << 13;
			seed ^= seed >>> 17;
			seed ^= seed << 5;
			return (seed >>> 0) % below;
		};
		const middle = Array.from({ length: 20_000 }, (_, i) => `src/m/${i}`);
		const edges: Edge[] = [];
		const add = (source: string, target: string): number =>
			edges.push({ source, target, external: false, importKinds: [] });
		for (let i = 0; i < 3_000; i++) {
			for (let k = 0; k < 10; k++) add(`src/a/${i}`, middle[random(middle.length)]);
		}
		for (const file of middle) {
			for (let k = 0; k < 10; k++) add(file, middle[random(middle.length)]);
			if (random(10) === 0) add(file, `src/f/${random(2_000)}`);
		}

		const start = performance.now();
		const violations = gatherTransitiveDependencyViolations(
			edges,
			inPath('src/a/**'),
			inPath('src/f/**')
		);
		const elapsedMs = performance.now() - start;

		expect(violations).toHaveLength(3_000);
		expect(elapsedMs).toBeLessThan(5000);
	});
});
