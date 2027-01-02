import { gatherDependOnFileViolations } from './depend-on-files';
import { ProjectedEdge } from '../../common/projection/project-edges';
import { RegexFactory } from '../../common/regex-factory';

describe('dependOnFiles', () => {
	describe('when negated', () => {
		it('should find violations', () => {
			const edges = [
				simpleEdge('a', 'b'),
				simpleEdge('b', 'c'),
				simpleEdge('a', 'c'),
			];
			const violations = gatherDependOnFileViolations(
				edges,
				[
					{
						regExp: /a/,
						options: {
							target: 'path',
						},
					},
				],
				[
					{
						regExp: /b/,
						options: {
							target: 'path',
						},
					},
				],
				true
			);
			expect(violations).toMatchObject([
				{
					dependency: {
						cumulatedEdges: expect.any(Array),
						sourceLabel: 'a',
						targetLabel: 'b',
					},
					isNegated: true,
				},
			]);
		});

		it('should find multiple violations', () => {
			const edges = [
				simpleEdge('a1', 'b'),
				simpleEdge('a2', 'c'),
				simpleEdge('b', 'c'),
			];
			const violations = gatherDependOnFileViolations(
				edges,
				[
					{
						regExp: /a./,
						options: {
							target: 'path',
						},
					},
				],
				[
					{
						regExp: /(b|c)/,
						options: {
							target: 'path',
						},
					},
				],
				true
			);
			expect(violations).toMatchObject([
				{
					dependency: {
						cumulatedEdges: expect.any(Array),
						sourceLabel: 'a1',
						targetLabel: 'b',
					},
					isNegated: true,
				},
				{
					dependency: {
						cumulatedEdges: expect.any(Array),
						sourceLabel: 'a2',
						targetLabel: 'c',
					},
					isNegated: true,
				},
			]);
		});

		it('should not report dependencies that match target exclusions', () => {
			const edges = [
				simpleEdge(
					'src/app/customers/customer.component.ts',
					'src/app/orders/index.ts'
				),
				simpleEdge(
					'src/app/customers/customer.component.ts',
					'src/app/orders/internal/order.service.ts'
				),
			];
			const violations = gatherDependOnFileViolations(
				edges,
				[RegexFactory.pathMatcher('src/app/customers/**')],
				[
					RegexFactory.folderMatcher('src/app/orders/**', {
						except: ['index.ts', 'public-api.ts'],
					}),
				],
				true
			);

			expect(violations).toMatchObject([
				{
					dependency: {
						sourceLabel: 'src/app/customers/customer.component.ts',
						targetLabel: 'src/app/orders/internal/order.service.ts',
					},
					isNegated: true,
				},
			]);
		});

		it('should not report dependencies whose source matches source exclusions', () => {
			const edges = [
				simpleEdge(
					'src/app/orders/orders-shell.component.ts',
					'src/app/orders/internal/order.service.ts'
				),
				simpleEdge(
					'src/app/customers/customer.component.ts',
					'src/app/orders/internal/order.service.ts'
				),
			];
			const violations = gatherDependOnFileViolations(
				edges,
				[
					RegexFactory.pathMatcher('src/app/**/*.ts', {
						except: 'src/app/orders/**',
					}),
				],
				[RegexFactory.folderMatcher('src/app/orders/**')],
				true
			);

			expect(violations).toMatchObject([
				{
					dependency: {
						sourceLabel: 'src/app/customers/customer.component.ts',
						targetLabel: 'src/app/orders/internal/order.service.ts',
					},
					isNegated: true,
				},
			]);
		});

		it('should throw a user error when no patterns are given', () => {
			expect(() => gatherDependOnFileViolations([], [], [], true)).toThrow(
				'object and subject patterns must be set'
			);
		});

		it('does not report a file as depending on itself when the source and target are the same folder', () => {
			const ports = /^src\/api\/ports\//;
			const edges = [
				simpleEdge('src/api/ports/car-port.ts', 'src/api/ports/car-port.ts'),
				simpleEdge('src/api/ports/bike-port.ts', 'src/api/ports/bike-port.ts'),
				simpleEdge('src/api/ports/car-port.ts', 'src/api/ports/bike-port.ts'),
			];
			const violations = gatherDependOnFileViolations(
				edges,
				[{ regExp: ports, options: { target: 'path' } }],
				[{ regExp: ports, options: { target: 'path' } }],
				true
			);

			expect(violations).toMatchObject([
				{
					dependency: {
						sourceLabel: 'src/api/ports/car-port.ts',
						targetLabel: 'src/api/ports/bike-port.ts',
					},
					isNegated: true,
				},
			]);
		});
	});

	describe('when not negated', () => {
		it('should throw a user error when no patterns are given', () => {
			expect(() => gatherDependOnFileViolations([], [], [], false)).toThrow(
				'object and subject patterns must be set'
			);
		});

		it('should find multiple violations', () => {
			const edges = [
				simpleEdge('a', 'b'),
				simpleEdge('b', 'c'),
				simpleEdge('a', 'c'),
			];
			const violations = gatherDependOnFileViolations(
				edges,
				[
					{
						regExp: /a/,
						options: {
							target: 'path',
						},
					},
				],
				[
					{
						regExp: /b/,
						options: {
							target: 'path',
						},
					},
				],
				false
			);
			expect(violations).toHaveLength(2);
			expect(violations[0]).toMatchObject({
				dependency: {
					cumulatedEdges: [
						{
							source: 'b',
							target: 'c',
							external: false,
							importKinds: [],
						},
					],
					sourceLabel: 'b',
					targetLabel: 'c',
				},
				isNegated: false,
			});
			expect(violations[1]).toMatchObject({
				dependency: {
					cumulatedEdges: [
						{
							source: 'a',
							target: 'c',
							external: false,
							importKinds: [],
						},
					],
					sourceLabel: 'a',
					targetLabel: 'c',
				},
				isNegated: false,
			});
		});

		it('should not find violations', () => {
			const edges = [simpleEdge('a', 'b')];
			const violations = gatherDependOnFileViolations(
				edges,
				[
					{
						regExp: /a/,
						options: {
							target: 'path',
						},
					},
				],
				[
					{
						regExp: /b/,
						options: {
							target: 'path',
						},
					},
				],
				false
			);
			expect(violations).toEqual([]);
		});
	});

	it('checks 200,000 dependencies in linear time', () => {
		// Looking each edge up in the lists of matching edges took about 12 s here; matching
		// the 400,000 labels against the patterns is most of the 3 s allowed.
		const edges = Array.from({ length: 200_000 }, (_, i) =>
			simpleEdge(`src/ui/file-${i}.ts`, `src/${i % 2 ? 'db' : 'ui'}/file-${i}.ts`)
		);
		const ui = [{ regExp: /^src\/ui\//, options: { target: 'path' as const } }];
		const db = [{ regExp: /^src\/db\//, options: { target: 'path' as const } }];

		const start = performance.now();
		const forbidden = gatherDependOnFileViolations(edges, ui, db, true);
		const required = gatherDependOnFileViolations(edges, ui, db, false);
		const elapsedMs = performance.now() - start;

		expect(forbidden).toHaveLength(100_000);
		expect(required).toHaveLength(100_000);
		expect(elapsedMs).toBeLessThan(3000);
	});

	function simpleEdge(from: string, to: string): ProjectedEdge {
		return {
			sourceLabel: from,
			targetLabel: to,
			cumulatedEdges: [
				{
					source: from,
					target: to,
					external: false,
					importKinds: [],
				},
			],
		};
	}
});
