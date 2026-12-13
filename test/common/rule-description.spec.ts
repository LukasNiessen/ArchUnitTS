import path from 'path';
import { projectFiles } from '../../src/files';
import { nxProjectSlices, projectSlices } from '../../src/slices';
import { metrics } from '../../src/metrics';
import { RegexFactory } from '../../src/common/regex-factory';
import {
	describeRule,
	describeSelection,
	RULE_DESCRIPTION,
} from '../../src/common/fluentapi/rule';

describe('because()', () => {
	const rule = () =>
		projectFiles()
			.inFolder('src/ui/**')
			.shouldNot()
			.dependOnFiles()
			.inFolder('src/db/**');

	it('records the trimmed reason and returns the rule', () => {
		const original = rule();
		const result = original.because(
			'  the UI reaches the database through services '
		);

		expect(result).toBe(original);
		expect(describeRule(result)?.reason).toBe(
			'the UI reaches the database through services'
		);
	});

	it.each(['', '   ', '\n\t'])('rejects a blank reason (%j)', (reason) => {
		expect(() => rule().because(reason)).toThrow(
			'because() needs a reason that says why this rule exists.'
		);
	});

	it('rejects a reason that is not text', () => {
		expect(() => rule().because(undefined as unknown as string)).toThrow(
			'because() needs a reason'
		);
	});

	it('keeps the reason when the rule is chained further', () => {
		const files = rule().because('reason').inFolder('src/legacy/**');
		const slices = projectSlices()
			.definedBy('src/(**)/')
			.shouldNot()
			.containDependency('a', 'b')
			.because('reason')
			.containDependency('c', 'd');

		expect(describeRule(files)?.reason).toBe('reason');
		expect(describeRule(slices)?.reason).toBe('reason');
	});

	it('is available on every kind of rule', () => {
		const rules = [
			rule(),
			projectFiles().inFolder('src/**').should().haveNoCycles(),
			projectFiles().inFolder('src/**').should().haveName('*.ts'),
			projectFiles()
				.inFolder('src/**')
				.should()
				.adhereTo(() => true, 'anything'),
			projectSlices()
				.definedBy('src/(**)/')
				.shouldNot()
				.containDependency('a', 'b'),
			projectSlices()
				.definedBy('src/(**)/')
				.should()
				.adhereToDiagram('@startuml\n@enduml'),
			metrics().lcom().lcom96b().shouldBeBelow(1),
			metrics().count().methodCount().shouldBeBelow(1),
			metrics().count().linesOfCode().shouldBeBelow(1),
			metrics().distance().abstractness().shouldBeAbove(0),
			metrics().distance().notInZoneOfPain(),
			metrics()
				.customMetric('m', 'd', () => 0)
				.shouldBeBelow(1),
			metrics()
				.customMetric('m', 'd', () => 0)
				.shouldSatisfy(() => true),
		];

		for (const each of rules) {
			expect(describeRule(each.because('why'))?.reason).toBe('why');
		}
	});
});

describe('rule descriptions', () => {
	it('state the rule with the patterns as written', () => {
		const description = describeRule(
			projectFiles()
				.inFolder('src/app/**', { except: 'src/app/legacy/**' })
				.withName('*.ts')
				.should()
				.dependOnFiles()
				.inPath(/^src\/shared\//)
		);

		expect(description?.rule).toBe(
			"files in folder 'src/app/**' except 'src/app/legacy/**' and with name '*.ts' should depend on files in path /^src\\/shared\\//"
		);
		expect(description?.compiledPatterns.map((each) => each.pattern)).toEqual([
			'src/app/**',
			'src/app/legacy/**',
			'*.ts',
		]);
	});

	it('are not part of the fluent API', () => {
		const rule = projectFiles().inFolder('src/**').should().haveNoCycles();

		expect(Object.keys(rule)).not.toContain('describeRule');
		expect(typeof rule[RULE_DESCRIPTION]).toBe('function');
	});

	it('are absent for checkables that are not built-in rules', () => {
		expect(describeRule({ check: async () => [] })).toBeUndefined();
		expect(describeRule(undefined)).toBeUndefined();
	});

	it('describe a selection without filters by its noun alone', () => {
		expect(describeSelection('classes', [])).toBe('classes');
		expect(
			describeSelection('files', [RegexFactory.classNameMatcher('*Service')])
		).toBe("files matching '*Service'");
	});

	it('name the folder that the file paths of file and slice rules start from', () => {
		const tsconfig = path.join('test', 'failure-output', 'project', 'tsconfig.json');
		const projectRoot = path.resolve('test', 'failure-output', 'project');

		expect(
			describeRule(
				projectFiles(tsconfig).inFolder('src/**').should().haveNoCycles()
			)?.projectRoot
		).toBe(projectRoot);
		expect(
			describeRule(
				projectSlices(tsconfig)
					.definedBy('src/(**)/')
					.shouldNot()
					.containDependency('a', 'b')
			)?.projectRoot
		).toBe(projectRoot);
		// Without a tsconfig, the one found from the working directory upwards
		expect(
			describeRule(projectFiles().inFolder('src/**').should().haveNoCycles())
				?.projectRoot
		).toBe(process.cwd());
		// Nx slices are projects, not files; metric paths are relative to the working directory
		expect(
			describeRule(nxProjectSlices().shouldNot().containDependency('a', 'b'))
				?.projectRoot
		).toBeUndefined();
		expect(
			describeRule(metrics().count().linesOfCode().shouldBeBelow(10))?.projectRoot
		).toBeUndefined();
	});

	it('are never what breaks a failure message', () => {
		const throwing = new Proxy(
			{},
			{
				get: () => {
					throw new Error('no access');
				},
			}
		);
		const describedBy = (description: unknown) => ({
			check: async () => [],
			[RULE_DESCRIPTION]: () => description,
		});

		expect(describeRule(throwing)).toBeUndefined();
		expect(
			describeRule({
				check: async () => [],
				[RULE_DESCRIPTION]: () => {
					throw new Error('broken');
				},
			})
		).toBeUndefined();
		expect(describeRule(describedBy(undefined))).toBeUndefined();
		expect(
			describeRule(describedBy({ sentence: 'from another version' }))
		).toBeUndefined();
		expect(
			describeRule(
				describedBy({
					rule: 'files should have no cycles',
					reason: 42,
					compiledPatterns: 'not a list',
					projectRoot: {},
				})
			)
		).toEqual({ rule: 'files should have no cycles', compiledPatterns: [] });
	});
});
