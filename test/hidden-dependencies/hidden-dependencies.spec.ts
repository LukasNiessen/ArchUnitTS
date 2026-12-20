import path from 'path';
import { projectFiles, extractGraph } from '../..';
import { ViolatingCycle, ViolatingFileDependency } from '../../src/files/assertion';
import { ImportKind } from '../../src/common/util/import-kinds';
import { Edge } from '../../src/common/extraction/graph';

/**
 * Dependencies that are easy to miss: they do not use a top-level `import` statement.
 * They count only with the `extendedDependencies` option; by default the graph is the
 * one earlier versions extracted, so existing rules keep their results.
 */
describe('hidden dependencies', () => {
	const tsConfig = path.join(__dirname, 'project', 'tsconfig.json');
	const extended = { extendedDependencies: true };

	/** The dependencies between the fixture's own files, without the self-edges. */
	const dependencies = (graph: Edge[]) =>
		graph
			.filter(
				(edge) => edge.source.startsWith('src/') && edge.source !== edge.target
			)
			.map(({ source, target, external, importKinds }) => ({
				source,
				target,
				external,
				importKinds,
			}))
			.sort((a, b) => a.source.localeCompare(b.source));

	describe('by default', () => {
		it('only import declarations are dependencies, as in earlier versions', async () => {
			// Not here: the re-export in src/shared, the import() in src/cycle, the
			// require() in src/legacy, the import('../db/db').Row in src/types and the
			// import-equals declaration in src/import-equals.
			expect(dependencies(await extractGraph(tsConfig))).toEqual([
				{
					source: 'src/cycle/a.ts',
					target: 'src/cycle/b.ts',
					external: false,
					importKinds: [ImportKind.VALUE, ImportKind.NAMED],
				},
				{
					source: 'src/ui/via-barrel.ts',
					target: 'src/shared/index.ts',
					external: false,
					importKinds: [ImportKind.VALUE, ImportKind.NAMED],
				},
			]);
		});

		it.each([
			['a re-export', 'src/shared/**'],
			['a require() call', 'src/legacy/**'],
			["an import('…').Type reference", 'src/types/**'],
			['an import-equals declaration', 'src/import-equals/**'],
		])('a rule passes as before for %s', async (_kind, folder) => {
			const violations = await projectFiles(tsConfig)
				.inFolder(folder)
				.shouldNot()
				.dependOnFiles()
				.inFolder('src/db/**')
				.check();

			expect(violations).toEqual([]);
		});

		it('a cycle rule passes as before for a cycle through a lazy import', async () => {
			const violations = await projectFiles(tsConfig)
				.inFolder('src/cycle/**')
				.should()
				.haveNoCycles()
				.check();

			expect(violations).toEqual([]);
		});

		it('keeps the dependency of the importing file on the barrel itself, with its location', async () => {
			const graph = await extractGraph(tsConfig);

			expect(graph).toContainEqual(
				expect.objectContaining({
					source: 'src/ui/via-barrel.ts',
					target: 'src/shared/index.ts',
					specifier: '../shared',
					line: 1,
					column: 1,
				})
			);
		});
	});

	describe('with extendedDependencies', () => {
		it('sees a dependency that is forwarded through a barrel file', async () => {
			const violations = await projectFiles(tsConfig)
				.inFolder('src/shared/**')
				.shouldNot()
				.dependOnFiles()
				.inFolder('src/db/**')
				.check(extended);

			expect(violations).toHaveLength(1);
			const violation = violations[0] as ViolatingFileDependency;
			expect(violation.dependency.sourceLabel).toBe('src/shared/index.ts');
			expect(violation.dependency.targetLabel).toBe('src/db/db.ts');
			expect(violation.dependency.cumulatedEdges[0]).toMatchObject({
				specifier: '../db/db',
				line: 2,
				column: 1,
				importKinds: [ImportKind.VALUE, ImportKind.RE_EXPORT, ImportKind.NAMED],
			});
		});

		it('sees a cycle that is hidden behind a lazy import', async () => {
			const violations = await projectFiles(tsConfig)
				.inFolder('src/cycle/**')
				.should()
				.haveNoCycles()
				.check(extended);

			expect(violations).toHaveLength(1);
			const cycle = (violations[0] as ViolatingCycle).cycle;
			const lazyEdge = cycle
				.flatMap((edge) => edge.cumulatedEdges)
				.find((edge) => edge.importKinds.includes(ImportKind.DYNAMIC));
			expect(lazyEdge).toMatchObject({
				source: 'src/cycle/b.ts',
				target: 'src/cycle/a.ts',
				specifier: './a',
				line: 5,
			});
		});

		it('sees require calls inside functions', async () => {
			const violations = await projectFiles(tsConfig)
				.inFolder('src/legacy/**')
				.shouldNot()
				.dependOnFiles()
				.inFolder('src/db/**')
				.check(extended);

			expect(violations).toHaveLength(1);
			expect(
				(violations[0] as ViolatingFileDependency).dependency.cumulatedEdges[0]
			).toMatchObject({
				specifier: '../db/db',
				line: 2,
				importKinds: [ImportKind.VALUE, ImportKind.REQUIRE],
			});
		});

		it('sees inline type imports', async () => {
			const violations = await projectFiles(tsConfig)
				.inFolder('src/types/**')
				.shouldNot()
				.dependOnFiles()
				.inFolder('src/db/**')
				.check(extended);

			expect(violations).toHaveLength(1);
			expect(
				(violations[0] as ViolatingFileDependency).dependency.cumulatedEdges[0]
					.importKinds
			).toEqual([ImportKind.TYPE]);
		});

		it('sees import-equals declarations', async () => {
			const violations = await projectFiles(tsConfig)
				.inFolder('src/import-equals/**')
				.shouldNot()
				.dependOnFiles()
				.inFolder('src/db/**')
				.check(extended);

			expect(violations).toHaveLength(1);
			expect(
				(violations[0] as ViolatingFileDependency).dependency.cumulatedEdges[0]
			).toMatchObject({
				specifier: '../db/db',
				line: 1,
				column: 1,
				importKinds: [ImportKind.VALUE, ImportKind.REQUIRE],
			});
		});

		it('extracts a graph of its own, next to the default one', async () => {
			const reExport = expect.objectContaining({
				source: 'src/shared/index.ts',
				target: 'src/db/db.ts',
			});

			expect(await extractGraph(tsConfig, extended)).toContainEqual(reExport);
			expect(await extractGraph(tsConfig)).not.toContainEqual(reExport);
			expect(await extractGraph(tsConfig, extended)).toContainEqual(reExport);
		});
	});
});
