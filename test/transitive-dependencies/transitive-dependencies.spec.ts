import path from 'path';
import { projectFiles, describeRule, Checkable } from '../..';
import { EmptyTestViolation } from '../../src/common/assertion';
import { ViolatingTransitiveDependency } from '../../src/files/assertion';
import { ResultFactory, ViolationFactory } from '../../src/testing/common';
import { globToRegExp } from '../../src/common/glob';

/*
 * src/domain/order.ts  → src/shared/index.ts (barrel) → src/infra/db.ts → src/infra/pool.ts
 *                                                     → src/infra/pool.ts
 * src/domain/direct.ts → src/infra/db.ts
 * src/domain/caller.ts → src/domain/direct.ts
 * src/domain/long.ts   → src/shared/a.ts ⇄ src/shared/c.ts → src/infra/pool.ts
 *                      → src/shared/short.ts (import and import()) → src/infra/pool.ts
 * src/domain/clean.ts  → src/shared/format.ts
 * src/domain/order.mock.ts → src/infra/pool.ts (test-only code)
 */
const project = path.join(__dirname, 'project', 'tsconfig.json');

const P = `${path.relative(process.cwd(), path.dirname(project)).split(path.sep).join('/')}/`;

const domainShouldNotReachInfra = () =>
	projectFiles(project)
		.inFolder('src/domain/**', { except: { withName: '*.mock.ts' } })
		.shouldNot()
		.transitivelyDependOnFiles()
		.inFolder('src/infra/**');

const chains = (violations: unknown[]): string[] =>
	violations.map((violation) => {
		const { chain } = violation as ViolatingTransitiveDependency;
		return [chain[0].sourceLabel, ...chain.map((edge) => edge.targetLabel)].join(
			' > '
		);
	});

describe('transitively depend on files', () => {
	it('finds a dependency through a barrel file, with the whole chain', async () => {
		const violations = await domainShouldNotReachInfra().check();

		expect(violations.every((v) => v instanceof ViolatingTransitiveDependency)).toBe(
			true
		);
		expect(chains(violations)).toEqual([
			'src/domain/direct.ts > src/infra/db.ts',
			'src/domain/long.ts > src/shared/short.ts > src/infra/pool.ts',
			'src/domain/order.ts > src/shared/index.ts > src/infra/db.ts',
		]);
	});

	it('reports a selected file once when it reaches several forbidden files, with the chain to the nearest', async () => {
		// Through the barrel, order.ts reaches db.ts and pool.ts in two steps each;
		// db.ts comes first by path
		const violations = await domainShouldNotReachInfra().check();

		expect(
			chains(violations).filter((chain) => chain.startsWith('src/domain/order.ts'))
		).toEqual(['src/domain/order.ts > src/shared/index.ts > src/infra/db.ts']);
	});

	it('the direct rule misses the barrel and the longer chains', async () => {
		const violations = await projectFiles(project)
			.inFolder('src/domain/**', { except: { withName: '*.mock.ts' } })
			.shouldNot()
			.dependOnFiles()
			.inFolder('src/infra/**')
			.check();

		expect(violations).toHaveLength(1);
	});

	it('reports a selected file where the chain leaves the selection, not the files that use it', async () => {
		// caller.ts reaches infra only through direct.ts, which is reported itself
		const violations = await domainShouldNotReachInfra().check();

		expect(chains(violations).some((chain) => chain.includes('caller.ts'))).toBe(
			false
		);
	});

	it('ends a chain at the first forbidden file', async () => {
		// db.ts imports pool.ts, but direct.ts is reported for db.ts only
		const violations = await domainShouldNotReachInfra().check();

		expect(chains(violations)).not.toContain(
			'src/domain/direct.ts > src/infra/db.ts > src/infra/pool.ts'
		);
	});

	it('keeps the references behind each step of the chain', async () => {
		const violations = await domainShouldNotReachInfra().check();
		const long = violations[1] as ViolatingTransitiveDependency;
		const order = violations[2] as ViolatingTransitiveDependency;
		const references = (violation: ViolatingTransitiveDependency): string[][] =>
			violation.chain.map((edge) =>
				edge.cumulatedEdges.map((e) => `${e.line}:${e.column} ${e.specifier}`)
			);

		expect(order.source).toBe('src/domain/order.ts');
		expect(order.target).toBe('src/infra/db.ts');
		expect(references(order)).toEqual([['1:1 ../shared'], ['2:1 ../infra/db']]);
		expect(references(long)).toEqual([
			['2:1 ../shared/short', '7:9 ../shared/short'],
			['1:1 ../infra/pool'],
		]);
	});

	it('fails as an empty test when no file is selected or forbidden', async () => {
		const noSubject = await projectFiles(project)
			.inFolder('src/domian/**')
			.shouldNot()
			.transitivelyDependOnFiles()
			.inFolder('src/infra/**')
			.check();
		const noTarget = await projectFiles(project)
			.inFolder('src/domain/**')
			.shouldNot()
			.transitivelyDependOnFiles()
			.inFolder('src/infar/**')
			.check();

		expect(noSubject).toHaveLength(1);
		expect(noSubject[0]).toBeInstanceOf(EmptyTestViolation);
		expect((noSubject[0] as EmptyTestViolation).selection).toBe('files');
		expect(noTarget).toHaveLength(1);
		expect(noTarget[0]).toBeInstanceOf(EmptyTestViolation);
		expect((noTarget[0] as EmptyTestViolation).selection).toBe('dependencies');
		expect(
			await projectFiles(project)
				.inFolder('src/domian/**')
				.shouldNot()
				.transitivelyDependOnFiles()
				.inFolder('src/infra/**')
				.check({ allowEmptyTests: true })
		).toEqual([]);
	});

	describe('the forbidden files', () => {
		const fromDomain = () =>
			projectFiles(project)
				.inFolder('src/domain/**', { except: { withName: '*.mock.ts' } })
				.shouldNot()
				.transitivelyDependOnFiles();

		const toPool = [
			'src/domain/direct.ts > src/infra/db.ts > src/infra/pool.ts',
			'src/domain/long.ts > src/shared/short.ts > src/infra/pool.ts',
			'src/domain/order.ts > src/shared/index.ts > src/infra/pool.ts',
		];
		const toDb = [
			'src/domain/direct.ts > src/infra/db.ts',
			'src/domain/order.ts > src/shared/index.ts > src/infra/db.ts',
		];

		it('by name: a file that is not forbidden is a step on the way', async () => {
			// db.ts is not forbidden here, so chains go on through it to pool.ts
			const violations = await fromDomain().withName('pool.ts').check();

			expect(chains(violations)).toEqual(toPool);
		});

		it('by path', async () => {
			const violations = await fromDomain().inPath('src/infra/db.ts').check();

			expect(chains(violations)).toEqual(toDb);
		});

		it('chained filters narrow them down: a forbidden file matches all of them', async () => {
			const byName = fromDomain().inFolder('src/infra/**').withName('pool.ts');
			const byPath = fromDomain()
				.inFolder('src/infra/**')
				.inPath('src/infra/db.ts');
			const byFolder = fromDomain().withName('*.ts').inFolder('src/infra/**');
			// A later filter narrows the earlier ones down, it does not replace them
			const nameThenPath = fromDomain()
				.withName('pool.ts')
				.inPath(/^src\/infra\//);
			const nameThenFolder = fromDomain()
				.withName('db.ts')
				.inFolder('src/infra/**');
			const noFile = fromDomain().inFolder('src/infra/**').withName('format.ts');

			expect(chains(await byName.check())).toEqual(toPool);
			expect(chains(await byPath.check())).toEqual(toDb);
			expect(chains(await nameThenPath.check())).toEqual(toPool);
			expect(chains(await nameThenFolder.check())).toEqual(toDb);
			expect(chains(await byFolder.check())).toEqual(
				chains(await domainShouldNotReachInfra().check())
			);
			// format.ts is not in src/infra
			const empty = await noFile.check();
			expect(empty).toHaveLength(1);
			expect((empty[0] as EmptyTestViolation).selection).toBe('dependencies');
		});

		it('chained filters appear in the rule and keep its reason', () => {
			const reason = 'the domain stays independent of the database';
			const rule = fromDomain()
				.inFolder('src/infra/**')
				.because(reason)
				.withName('pool.ts');
			const thenPath = fromDomain()
				.withName('pool.ts')
				.because(reason)
				.inPath('src/infra/pool.ts');
			const thenFolder = fromDomain()
				.withName('pool.ts')
				.because(reason)
				.inFolder('src/infra/**');

			expect(describeRule(rule)?.rule).toBe(
				"files in folder 'src/domain/**' except '*.mock.ts' should not transitively depend on files in folder 'src/infra/**' and with name 'pool.ts'"
			);
			for (const chained of [rule, thenPath, thenFolder]) {
				expect(describeRule(chained)?.reason).toBe(reason);
			}
		});
	});

	it('passes when nothing reaches the forbidden files', async () => {
		const violations = await projectFiles(project)
			.inPath('src/domain/clean.ts')
			.shouldNot()
			.transitivelyDependOnFiles()
			.inFolder('src/infra/**')
			.check();

		expect(violations).toEqual([]);
	});

	describe('failure output', () => {
		const savedEnv = { ...process.env };

		beforeEach(() => {
			process.env.NO_COLOR = '1';
			delete process.env.FORCE_COLOR;
		});

		afterAll(() => {
			process.env = savedEnv;
		});

		const failureMessage = async (checkable: Checkable): Promise<string> => {
			const violations = await checkable.check();
			const rule = describeRule(checkable);
			return ResultFactory.result(
				false,
				violations.map((violation) =>
					ViolationFactory.from(violation, rule?.projectRoot)
				),
				rule
			).message();
		};

		it('one violation per selected file, one line per reference on its chain, a step with several references once', async () => {
			const rule = domainShouldNotReachInfra().because(
				'the domain stays independent of the database'
			);

			const message = await failureMessage(rule);

			expect(message).toContain(
				[
					'Architecture rule failed with 3 violations',
					'',
					"Rule:     files in folder 'src/domain/**' except '*.mock.ts' should not transitively depend on files in folder 'src/infra/**'",
					'Because:  the domain stays independent of the database',
					`Compiled: 'src/domain/**' = ${globToRegExp('src/domain/**')}`,
					`          '*.mock.ts' = ${globToRegExp('*.mock.ts')}`,
					`          'src/infra/**' = ${globToRegExp('src/infra/**')}`,
					'',
					`1. ${P}src/domain/direct.ts:1:1 → ${P}src/infra/db.ts   import '../infra/db'`,
					// A step with two imports: the first one, the second under it
					`2. ${P}src/domain/long.ts:2:1 → ${P}src/shared/short.ts   import '../shared/short'`,
					`     ${P}src/domain/long.ts:7:9 → ${P}src/shared/short.ts   import('../shared/short')`,
					`   ${P}src/shared/short.ts:1:1 → ${P}src/infra/pool.ts   import '../infra/pool'`,
					`3. ${P}src/domain/order.ts:1:1 → ${P}src/shared/index.ts   import '../shared'`,
					`   ${P}src/shared/index.ts:2:1 → ${P}src/infra/db.ts   export from '../infra/db'`,
					'',
				].join('\n')
			);
		});
	});
});
