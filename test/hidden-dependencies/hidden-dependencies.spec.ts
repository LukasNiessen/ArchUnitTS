import path from 'path';
import { projectFiles, extractGraph } from '../..';
import { ViolatingCycle, ViolatingFileDependency } from '../../src/files/assertion';
import { ImportKind } from '../../src/common/util/import-kinds';

/**
 * Dependencies that are easy to miss: they do not use a top-level `import` statement.
 * Each of them used to pass architecture rules with zero violations.
 */
describe('hidden dependencies', () => {
	const tsConfig = path.join(__dirname, 'project', 'tsconfig.json');

	it('sees a dependency that is forwarded through a barrel file', async () => {
		const violations = await projectFiles(tsConfig)
			.inFolder('src/shared/**')
			.shouldNot()
			.dependOnFiles()
			.inFolder('src/db/**')
			.check();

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
			.check();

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
			.check();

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
			.check();

		expect(violations).toHaveLength(1);
		expect(
			(violations[0] as ViolatingFileDependency).dependency.cumulatedEdges[0]
				.importKinds
		).toEqual([ImportKind.TYPE]);
	});

	it('keeps the dependency of the importing file on the barrel itself', async () => {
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
