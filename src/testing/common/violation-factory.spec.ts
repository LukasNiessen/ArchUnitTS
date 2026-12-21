import path from 'path';
import { ViolationFactory } from './violation-factory';
import { ViolatingNode } from '../../files/assertion/matching-files';
import { ViolatingCycle } from '../../files/assertion/cycle-free';
import { ViolatingFileDependency } from '../../files/assertion/depend-on-files';
import { ViolatingEdge } from '../../slices/assertion/admissible-edges';
import { CustomFileViolation } from '../../files/assertion/custom-file-logic';
import { EmptyTestViolation } from '../../common/assertion/EmptyTestViolation';
import { MetricViolation } from '../../metrics/assertion/metric-thresholds';
import { FileCountViolation } from '../../metrics/fluentapi/metrics/count-metrics';
import { CustomMetricViolation } from '../../metrics/fluentapi/metrics/metrics-things';
import {
	DistanceViolation,
	ZoneViolation,
} from '../../metrics/fluentapi/metrics/distance-metrics';
import { ProjectedNode } from '../../common/projection/project-nodes';
import { ProjectedEdge } from '../../common/projection/project-edges';
import { Edge } from '../../common/extraction/graph';
import { ImportKind } from '../../common/util/import-kinds';
import { Violation } from '../../common/assertion';

const ESC = String.fromCharCode(27);

const node = (label: string): ProjectedNode => ({ label, incoming: [], outgoing: [] });

const importEdge = (
	source: string,
	target: string,
	specifier: string,
	line: number,
	column: number,
	importKinds: ImportKind[] = [ImportKind.NAMED, ImportKind.VALUE]
): Edge => ({ source, target, external: false, importKinds, specifier, line, column });

const fileDependency = (edge: Edge): ViolatingFileDependency =>
	new ViolatingFileDependency({
		sourceLabel: edge.source,
		targetLabel: edge.target,
		cumulatedEdges: [edge],
	});

describe('ViolationFactory', () => {
	const savedEnv = { ...process.env };

	beforeEach(() => {
		// Plain text, so the expectations below are the exact output.
		process.env.NO_COLOR = '1';
		delete process.env.FORCE_COLOR;
	});

	afterEach(() => {
		process.env = { ...savedEnv };
	});

	it('keeps the violation as details', () => {
		const violation = new ViolatingNode('*.test.ts', node('src/test.ts'), false);

		expect(ViolationFactory.from(violation).details).toBe(violation);
	});

	describe('file dependencies', () => {
		it('shows where the import is, the file it reaches and the import as written', () => {
			const violation = fileDependency(
				importEdge('src/ui/orders.ts', 'src/db/users.ts', '../db/users', 1, 1)
			);

			expect(ViolationFactory.from(violation).message).toBe(
				"src/ui/orders.ts:1:1 → src/db/users.ts   import '../db/users'"
			);
		});

		it.each([
			[[ImportKind.TYPE], "import type '../db/users'"],
			[[ImportKind.RE_EXPORT, ImportKind.VALUE], "export from '../db/users'"],
			[[ImportKind.RE_EXPORT, ImportKind.TYPE], "export type from '../db/users'"],
			[[ImportKind.DYNAMIC, ImportKind.VALUE], "import('../db/users')"],
			[[ImportKind.REQUIRE, ImportKind.VALUE], "require('../db/users')"],
		])('writes an import of kinds %j as %s', (kinds, written) => {
			const violation = fileDependency(
				importEdge(
					'src/ui/orders.ts',
					'src/db/users.ts',
					'../db/users',
					4,
					29,
					kinds
				)
			);

			expect(ViolationFactory.from(violation).message).toBe(
				`src/ui/orders.ts:4:29 → src/db/users.ts   ${written}`
			);
		});

		it('leaves out the position and the reference when they are unknown', () => {
			const violation = fileDependency({
				source: 'src/a.ts',
				target: 'src/b.ts',
				external: false,
				importKinds: [],
			});

			expect(ViolationFactory.from(violation).message).toBe('src/a.ts → src/b.ts');
		});

		it('falls back to the projected labels when no import is recorded', () => {
			const violation = new ViolatingFileDependency({
				sourceLabel: 'src/a.ts',
				targetLabel: 'src/b.ts',
				cumulatedEdges: [],
			});

			expect(ViolationFactory.from(violation).message).toBe('src/a.ts → src/b.ts');
		});
	});

	it('lists every import of a cycle on its own line', () => {
		const cycle: ProjectedEdge[] = [
			{
				sourceLabel: 'src/cycle/a.ts',
				targetLabel: 'src/cycle/b.ts',
				cumulatedEdges: [
					importEdge('src/cycle/a.ts', 'src/cycle/b.ts', './b', 1, 1),
				],
			},
			{
				sourceLabel: 'src/cycle/b.ts',
				targetLabel: 'src/cycle/a.ts',
				cumulatedEdges: [
					importEdge('src/cycle/b.ts', 'src/cycle/a.ts', './a', 4, 22, [
						ImportKind.DYNAMIC,
						ImportKind.VALUE,
					]),
				],
			},
		];

		expect(ViolationFactory.from(new ViolatingCycle(cycle)).message).toBe(
			[
				"src/cycle/a.ts:1:1 → src/cycle/b.ts   import './b'",
				"src/cycle/b.ts:4:22 → src/cycle/a.ts   import('./a')",
			].join('\n')
		);
	});

	describe('slice dependencies', () => {
		it('names the slices, then the imports behind the dependency', () => {
			const violation = new ViolatingEdge(null, {
				sourceLabel: 'ui',
				targetLabel: 'db',
				cumulatedEdges: [
					importEdge(
						'src/ui/orders.ts',
						'src/db/users.ts',
						'../db/users',
						1,
						1
					),
					importEdge(
						'src/ui/orders.ts',
						'src/db/users.ts',
						'../db/users',
						4,
						29,
						[ImportKind.DYNAMIC, ImportKind.VALUE]
					),
				],
			});

			expect(ViolationFactory.from(violation).message).toBe(
				[
					'ui → db',
					"src/ui/orders.ts:1:1 → src/db/users.ts   import '../db/users'",
					"src/ui/orders.ts:4:29 → src/db/users.ts   import('../db/users')",
				].join('\n')
			);
		});

		it('names only the slices when no import is recorded', () => {
			const violation = new ViolatingEdge(null, {
				sourceLabel: 'ui',
				targetLabel: 'db',
				cumulatedEdges: [],
			});

			expect(ViolationFactory.from(violation).message).toBe('ui → db');
		});
	});

	it.each([false, true])(
		'shows the file of a file pattern violation (negated: %s)',
		(isNegated) => {
			const violation = new ViolatingNode(
				'*.test.ts',
				node('src/test.ts'),
				isNegated
			);

			expect(ViolationFactory.from(violation).message).toBe('src/test.ts');
		}
	);

	it('shows the file of a custom file violation', () => {
		const violation = new CustomFileViolation(
			'Custom rule failed',
			{
				path: 'src/test.ts',
				name: 'test',
				extension: 'ts',
				directory: 'src',
				content: 'const x = 1;',
				linesOfCode: 1,
			},
			'custom-rule'
		);

		expect(ViolationFactory.from(violation).message).toBe('src/test.ts');
	});

	describe('metrics', () => {
		it('shows the class and its measured value', () => {
			const violation = new MetricViolation(
				'MyClass',
				'src/my-class.ts',
				'methodCount',
				15,
				10,
				'below'
			);

			expect(ViolationFactory.from(violation).message).toBe(
				"src/my-class.ts   class 'MyClass', methodCount = 15"
			);
		});

		it('shows the class and value of a custom metric', () => {
			const violation = new CustomMetricViolation(
				'OrderService',
				'src/services/order-service.ts',
				'fieldsPerMethod',
				2.5,
				'too many fields'
			);

			expect(ViolationFactory.from(violation).message).toBe(
				"src/services/order-service.ts   class 'OrderService', fieldsPerMethod = 2.5"
			);
		});

		it('shows the measured value of a file', () => {
			const violation = new FileCountViolation(
				'src/test.ts',
				'linesOfCode',
				200,
				100,
				'below'
			);

			expect(ViolationFactory.from(violation).message).toBe(
				'src/test.ts   linesOfCode = 200'
			);
		});

		it('rounds a distance to three decimals', () => {
			const violation = new DistanceViolation(
				'src/domain/user.ts',
				'NormalizedDistance',
				0.123456,
				0.1,
				'below',
				'too far from the main sequence'
			);

			expect(ViolationFactory.from(violation).message).toBe(
				'src/domain/user.ts   NormalizedDistance = 0.123'
			);
		});

		it('shows abstractness and instability of a file in a zone', () => {
			const violation = new ZoneViolation(
				'src/db/db.ts',
				'zone-of-pain',
				0,
				0.25,
				'in the zone of pain'
			);

			expect(ViolationFactory.from(violation).message).toBe(
				'src/db/db.ts   Abstractness = 0, Instability = 0.25'
			);
		});
	});

	describe('empty tests', () => {
		const hint = [
			'This check is deliberate: a rule that selects no files always passes and protects nothing.',
			'Usually the pattern has a typo, or the files were moved or renamed.',
			'If the selection is meant to be empty, or you have another clear reason, you can turn this check off with { allowEmptyTests: true }.',
		];

		it('names the patterns as written and says why the check exists', () => {
			const violation = new EmptyTestViolation(['src/**/*.ts']);

			expect(ViolationFactory.from(violation).message).toBe(
				[
					"Empty test: no file matches 'src/**/*.ts' (the files this rule checks), so it checks nothing.",
					...hint,
				].join('\n')
			);
		});

		it('says when the patterns select the targets of dependencies', () => {
			const violation = new EmptyTestViolation(
				['src/legacy/**'],
				undefined,
				false,
				'dependencies'
			);

			expect(ViolationFactory.from(violation).message.split('\n')[0]).toBe(
				"Empty test: no file matches 'src/legacy/**' (the dependencies this rule targets), so it checks nothing."
			);
		});

		it('says when the rule only counts files with classes or interfaces', () => {
			const violation = new EmptyTestViolation(
				['**/db/**'],
				undefined,
				false,
				'filesWithTypes'
			);

			expect(
				ViolationFactory.from(violation).message.split('\n').slice(0, 3)
			).toEqual([
				"Empty test: no file with a class or interface matches '**/db/**' (the files this rule checks), so it checks nothing.",
				'This check is deliberate: a rule that selects no files with classes or interfaces always passes and protects nothing.',
				'Usually the pattern has a typo, or the files with classes or interfaces were moved or renamed.',
			]);
			expect(
				new EmptyTestViolation(['**/db/**'], undefined, false, 'filesWithClasses')
					.message
			).toBe(
				"No file with a class matches '**/db/**' (the files this rule checks), so this rule checks nothing"
			);
		});

		it('talks about classes when the rule checks classes', () => {
			const violation = new EmptyTestViolation([], undefined, false, 'classes');

			expect(
				ViolationFactory.from(violation).message.split('\n').slice(0, 2)
			).toEqual([
				'Empty test: this rule found no classes to check, so it checks nothing.',
				'This check is deliberate: a rule that selects no classes always passes and protects nothing.',
			]);
		});
	});

	describe('paths', () => {
		it('shows an absolute path inside the working directory relative to it', () => {
			const violation = new MetricViolation(
				'MyClass',
				path.join(process.cwd(), 'src', 'my-class.ts'),
				'methodCount',
				15,
				10,
				'below'
			);

			expect(ViolationFactory.from(violation).message).toBe(
				"src/my-class.ts   class 'MyClass', methodCount = 15"
			);
		});

		it('keeps an absolute path outside the working directory', () => {
			const outside = path.join(
				path.dirname(process.cwd()),
				'elsewhere',
				'my-class.ts'
			);
			const violation = new MetricViolation(
				'MyClass',
				outside,
				'methodCount',
				15,
				10,
				'below'
			);

			expect(ViolationFactory.from(violation).message).toBe(
				`${outside}   class 'MyClass', methodCount = 15`
			);
		});
	});

	describe('violations of custom checkables', () => {
		it('uses their own message', () => {
			const violation = { message: 'Controllers must not call repositories' };

			expect(ViolationFactory.from(violation).message).toBe(
				'Controllers must not call repositories'
			);
		});

		it('uses their own toString when they have no message', () => {
			class LayerViolation implements Violation {
				toString(): string {
					return 'src/ui/orders.ts reaches into the database layer';
				}
			}

			expect(ViolationFactory.from(new LayerViolation()).message).toBe(
				'src/ui/orders.ts reaches into the database layer'
			);
		});

		it('shows their kind and fields otherwise', () => {
			class LayerViolation implements Violation {
				constructor(readonly file: string) {}
			}

			expect(
				ViolationFactory.from(new LayerViolation('src/ui/orders.ts')).message
			).toBe('LayerViolation {"file":"src/ui/orders.ts"}');
			expect(ViolationFactory.from({ someField: 'value' }).message).toBe(
				'{"someField":"value"}'
			);
		});

		it('does not throw when describing them fails', () => {
			class BrokenViolation implements Violation {
				toString(): string {
					throw new Error('broken');
				}
			}

			expect(ViolationFactory.from(new BrokenViolation()).message).toBe(
				'Unknown Violation found'
			);
		});
	});

	describe('paths of file and slice rules', () => {
		const edge = importEdge(
			'src/ui/orders.ts',
			'src/db/users.ts',
			'../db/users',
			1,
			1
		);

		it('are shown relative to the working directory', () => {
			const projectRoot = path.join(process.cwd(), 'packages', 'api');

			expect(ViolationFactory.from(fileDependency(edge), projectRoot).message).toBe(
				"packages/api/src/ui/orders.ts:1:1 → packages/api/src/db/users.ts   import '../db/users'"
			);
			expect(
				ViolationFactory.from(
					new ViolatingNode('*.ts', node('src/test.ts'), false),
					projectRoot
				).message
			).toBe('packages/api/src/test.ts');
			expect(
				ViolationFactory.from(
					new ViolatingEdge(null, {
						sourceLabel: 'ui',
						targetLabel: 'db',
						cumulatedEdges: [edge],
					}),
					projectRoot
				).message
			).toBe(
				[
					'ui → db',
					"packages/api/src/ui/orders.ts:1:1 → packages/api/src/db/users.ts   import '../db/users'",
				].join('\n')
			);
		});

		it('stay as they are when the project is the working directory', () => {
			expect(
				ViolationFactory.from(fileDependency(edge), process.cwd()).message
			).toBe("src/ui/orders.ts:1:1 → src/db/users.ts   import '../db/users'");
		});

		it('are absolute when the project lies outside the working directory', () => {
			const projectRoot = path.join(path.dirname(process.cwd()), 'elsewhere');

			expect(ViolationFactory.from(fileDependency(edge), projectRoot).message).toBe(
				`${path.join(projectRoot, 'src', 'ui', 'orders.ts')}:1:1 → ${path.join(projectRoot, 'src', 'db', 'users.ts')}   import '../db/users'`
			);
		});
	});

	it('says when a check returned a violation without details', () => {
		expect(ViolationFactory.from(null as unknown as Violation).message).toBe(
			'A violation without details (null)'
		);
		expect(ViolationFactory.from(undefined as unknown as Violation).message).toBe(
			'A violation without details (undefined)'
		);
	});

	describe('colors', () => {
		const violation = fileDependency(
			importEdge('src/ui/orders.ts', 'src/db/users.ts', '../db/users', 1, 1)
		);

		it('writes no escape codes when colors are off', () => {
			expect(ViolationFactory.from(violation).message).not.toContain(ESC);
		});

		it('colors paths when colors are forced on', () => {
			delete process.env.NO_COLOR;
			process.env.FORCE_COLOR = '1';

			const message = ViolationFactory.from(violation).message;

			expect(message).toContain(`${ESC}[34msrc/ui/orders.ts${ESC}[0m`);
			expect(message.replace(new RegExp(`${ESC}\\[[0-9;]*m`, 'g'), '')).toBe(
				"src/ui/orders.ts:1:1 → src/db/users.ts   import '../db/users'"
			);
		});
	});
});
