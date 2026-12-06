import path from 'path';
import { clearGraphCache, extractGraph } from '../../src/common/extraction';
import { projectFiles } from '../../src/files';
import { ViolatingCycle, ViolatingFileDependency } from '../../src/files/assertion';
import { ViolationFactory } from '../../src/testing/common/violation-factory';

/**
 * Every file in this sample reaches into src/db through a different syntax.
 * A rule must see all of them; otherwise switching syntax is a way to evade it.
 */
describe('edge detection beyond top-level imports', () => {
	const tsConfig = path.resolve(__dirname, 'samples', 'edgedetection', 'tsconfig.json');

	beforeEach(() => {
		clearGraphCache();
	});

	it('extracts an edge for every module reference syntax', async () => {
		const edges = await extractGraph(tsConfig);

		const internalEdges = edges
			.filter((edge) => !edge.external && edge.source !== edge.target)
			.map((edge) => ({
				source: edge.source,
				target: edge.target,
				importKinds: edge.importKinds,
			}));

		expect(internalEdges).toEqual(
			expect.arrayContaining([
				{
					source: 'src/ui/static-import.ts',
					target: 'src/db/query.ts',
					importKinds: ['value', 'named'],
				},
				{
					source: 'src/ui/barrel-consumer.ts',
					target: 'src/shared/index.ts',
					importKinds: ['value', 'named'],
				},
				{
					source: 'src/shared/index.ts',
					target: 'src/db/query.ts',
					importKinds: ['value', 're-export'],
				},
				{
					source: 'src/shared/named-reexport.ts',
					target: 'src/db/connection.ts',
					importKinds: ['value', 're-export', 'named'],
				},
				{
					source: 'src/shared/type-reexport.ts',
					target: 'src/db/row.ts',
					importKinds: ['type', 're-export', 'named'],
				},
				{
					source: 'src/shared/namespace-reexport.ts',
					target: 'src/db/schema.ts',
					importKinds: ['value', 're-export', 'namespace'],
				},
				{
					source: 'src/ui/dynamic-import.ts',
					target: 'src/db/lazy.ts',
					importKinds: ['value', 'dynamic'],
				},
				{
					source: 'src/ui/require-call.ts',
					target: 'src/db/legacy.ts',
					importKinds: ['value', 'require'],
				},
				{
					source: 'src/ui/import-equals.ts',
					target: 'src/db/legacy.ts',
					importKinds: ['value', 'require'],
				},
				{
					source: 'src/ui/import-type.ts',
					target: 'src/db/row.ts',
					importKinds: ['type'],
				},
			])
		);
	});

	it('flags dependencies regardless of the import syntax used', async () => {
		const violations = await projectFiles(tsConfig)
			.inFolder('src/ui/**')
			.shouldNot()
			.dependOnFiles()
			.inFolder('src/db/**')
			.check();

		expect(dependencyPairs(violations)).toEqual([
			['src/ui/dynamic-import.ts', 'src/db/lazy.ts'],
			['src/ui/import-equals.ts', 'src/db/legacy.ts'],
			['src/ui/import-type.ts', 'src/db/row.ts'],
			['src/ui/require-call.ts', 'src/db/legacy.ts'],
			['src/ui/static-import.ts', 'src/db/query.ts'],
		]);
	});

	it('flags barrel files that re-export a forbidden module', async () => {
		const violations = await projectFiles(tsConfig)
			.inFolder('src/shared/**')
			.shouldNot()
			.dependOnFiles()
			.inFolder('src/db/**')
			.check();

		expect(dependencyPairs(violations)).toEqual([
			['src/shared/index.ts', 'src/db/query.ts'],
			['src/shared/named-reexport.ts', 'src/db/connection.ts'],
			['src/shared/namespace-reexport.ts', 'src/db/schema.ts'],
			['src/shared/type-reexport.ts', 'src/db/row.ts'],
		]);
	});

	it('names the import syntax in the violation message', async () => {
		const violations = await projectFiles(tsConfig)
			.inFolder('src/shared/**')
			.shouldNot()
			.dependOnFiles()
			.inPath('src/db/query.ts')
			.check();

		expect(violations).toHaveLength(1);
		expect(ViolationFactory.from(violations[0]).message).toContain(
			'(value, re-export)'
		);
	});

	it('detects import cycles that run through a barrel file', async () => {
		const violations = await projectFiles(tsConfig)
			.inFolder('src/cycle/**')
			.should()
			.haveNoCycles()
			.check();

		expect(violations).toHaveLength(1);
		const cycle = (violations[0] as ViolatingCycle).cycle.map(
			(edge) => `${edge.sourceLabel} -> ${edge.targetLabel}`
		);
		expect(cycle.sort()).toEqual([
			'src/cycle/index.ts -> src/cycle/order.ts',
			'src/cycle/order.ts -> src/cycle/index.ts',
		]);
	});

	function dependencyPairs(violations: unknown[]): string[][] {
		return (violations as ViolatingFileDependency[])
			.map((violation) => [
				violation.dependency.sourceLabel,
				violation.dependency.targetLabel,
			])
			.sort(([sourceA, targetA], [sourceB, targetB]) =>
				`${sourceA}->${targetA}`.localeCompare(`${sourceB}->${targetB}`)
			);
	}
});
