import path from 'path';
import {
	projectFiles,
	projectSlices,
	metrics,
	Checkable,
	CheckOptions,
	Violation,
	describeRule,
	RegexFactory,
} from '../..';
import { ResultFactory, ViolationFactory } from '../../src/testing/common';

/*
 * The complete plain-text failure message of each kind of rule. These messages are
 * read by developers and by coding agents, so changes to them should be deliberate.
 */

const project = path.join(__dirname, 'project', 'tsconfig.json');

/** A project without classes and interfaces, for the empty tests of distance rules. */
const projectWithoutTypes = path.join(
	__dirname,
	'project-without-types',
	'tsconfig.json'
);

/** Without it, the fixture's lazy `import()` calls are not dependencies. */
const narrow: CheckOptions = { extendedDependencies: false };

/**
 * The fixture's folder as seen from the working directory. File paths in violations are
 * relative to the tsconfig; messages show them relative to the working directory.
 */
const P = `${path.relative(process.cwd(), path.dirname(project)).split(path.sep).join('/')}/`;

const NOTE =
	'Architecture rules record deliberate design decisions, so usually the right fix is to change the code. Edit, skip or loosen this rule only if your task includes that, or if you are sure the rule itself is wrong or outdated. Changing or working around a rule just to make the tests pass or to get unblocked is never the right fix.';

const EMPTY_TEST_ADVICE = (plural: string) =>
	[
		`   This check is deliberate: a rule that selects no ${plural} always passes and protects nothing.`,
		`   Usually the pattern has a typo, or the ${plural} were moved or renamed.`,
		'   If the selection is meant to be empty, or you have another clear reason, you can turn this check off with { allowEmptyTests: true }.',
	].join('\n');

/** The regex a glob compiles to, as the message shows it. */
const compiled = (glob: string): string =>
	`'${glob}' = ${RegexFactory.pathMatcher(glob).regExp}`;

/** The message the test-framework adapters produce for a failing rule. */
const failureMessage = async (
	checkable: Checkable,
	options?: CheckOptions
): Promise<string> => {
	const violations = await checkable.check(options);
	const rule = describeRule(checkable);
	return ResultFactory.result(
		false,
		violations.map((violation) =>
			ViolationFactory.from(violation, rule?.projectRoot)
		),
		rule
	).message();
};

describe('failure output', () => {
	const savedEnv = { ...process.env };

	beforeEach(() => {
		process.env.NO_COLOR = '1';
		delete process.env.FORCE_COLOR;
	});

	afterAll(() => {
		process.env = savedEnv;
	});

	it('file dependencies: rule, reason, compiled globs, one line per import, as written', async () => {
		const rule = projectFiles(project)
			.inFolder('src/ui/**')
			.shouldNot()
			.dependOnFiles()
			.inFolder('src/db/**')
			.because('the UI reaches the database only through services');

		expect(await failureMessage(rule)).toBe(
			[
				'Architecture rule failed with 2 violations',
				'',
				"Rule:     files in folder 'src/ui/**' should not depend on files in folder 'src/db/**'",
				'Because:  the UI reaches the database only through services',
				`Compiled: ${compiled('src/ui/**')}`,
				`          ${compiled('src/db/**')}`,
				'',
				`1. ${P}src/ui/orders.ts:1:1 → ${P}src/db/db.ts   import '../db/db'`,
				`2. ${P}src/ui/orders.ts:4:29 → ${P}src/db/users.ts   import('../db/users')`,
				'',
				NOTE,
			].join('\n')
		);
	});

	it('file dependencies with extendedDependencies: false: import declarations only', async () => {
		const rule = projectFiles(project)
			.inFolder('src/ui/**')
			.shouldNot()
			.dependOnFiles()
			.inFolder('src/db/**')
			.because('the UI reaches the database only through services');

		expect(await failureMessage(rule, narrow)).toBe(
			[
				'Architecture rule failed with 1 violation',
				'',
				"Rule:     files in folder 'src/ui/**' should not depend on files in folder 'src/db/**'",
				'Because:  the UI reaches the database only through services',
				`Compiled: ${compiled('src/ui/**')}`,
				`          ${compiled('src/db/**')}`,
				'',
				`1. ${P}src/ui/orders.ts:1:1 → ${P}src/db/db.ts   import '../db/db'`,
				'',
				NOTE,
			].join('\n')
		);
	});

	it('cycles: one violation, one line per import of the cycle', async () => {
		// The fixture's cycle closes through a lazy import
		const rule = projectFiles(project).inFolder('src/**').should().haveNoCycles();

		expect(await failureMessage(rule)).toBe(
			[
				'Architecture rule failed with 1 violation',
				'',
				"Rule:     files in folder 'src/**' should have no cycles",
				`Compiled: ${compiled('src/**')}`,
				'',
				`1. ${P}src/cycle/b.ts:4:22 → ${P}src/cycle/a.ts   import('./a')`,
				`   ${P}src/cycle/a.ts:1:1 → ${P}src/cycle/b.ts   import './b'`,
				'',
				NOTE,
			].join('\n')
		);
	});

	it('empty test on the checked files: the four lines, no closing note', async () => {
		const rule = projectFiles(project)
			.inFolder('src/uii/**')
			.shouldNot()
			.dependOnFiles()
			.inFolder('src/db/**');

		expect(await failureMessage(rule)).toBe(
			[
				'Architecture rule failed with 1 violation',
				'',
				"Rule:     files in folder 'src/uii/**' should not depend on files in folder 'src/db/**'",
				`Compiled: ${compiled('src/uii/**')}`,
				`          ${compiled('src/db/**')}`,
				'',
				"1. Empty test: no file matches 'src/uii/**' (the files this rule checks), so it checks nothing.",
				EMPTY_TEST_ADVICE('files'),
			].join('\n')
		);
	});

	it('empty test on the dependency targets', async () => {
		const rule = projectFiles(project)
			.inFolder('src/ui/**')
			.shouldNot()
			.dependOnFiles()
			.inFolder('src/dbb/**');

		expect(await failureMessage(rule)).toContain(
			"1. Empty test: no file matches 'src/dbb/**' (the dependencies this rule targets), so it checks nothing."
		);
	});

	it('empty test of a cycle rule: no file is in the folder', async () => {
		const rule = projectFiles(project)
			.inFolder('src/cyclee/**')
			.should()
			.haveNoCycles();

		expect(await failureMessage(rule)).toBe(
			[
				'Architecture rule failed with 1 violation',
				'',
				"Rule:     files in folder 'src/cyclee/**' should have no cycles",
				`Compiled: ${compiled('src/cyclee/**')}`,
				'',
				"1. Empty test: no file matches 'src/cyclee/**' (the files this rule checks), so it checks nothing.",
				EMPTY_TEST_ADVICE('files'),
			].join('\n')
		);
	});

	it('file names: the plain path of each file', async () => {
		const rule = projectFiles(project)
			.inFolder('src/services/**')
			.should()
			.haveName('*.service.ts');

		expect(await failureMessage(rule)).toBe(
			[
				'Architecture rule failed with 1 violation',
				'',
				"Rule:     files in folder 'src/services/**' should have name '*.service.ts'",
				`Compiled: ${compiled('src/services/**')}`,
				`          ${compiled('*.service.ts')}`,
				'',
				`1. ${P}src/services/order-service.ts`,
				'',
				NOTE,
			].join('\n')
		);
	});

	it('custom file conditions: the condition in the rule, the file in the violation', async () => {
		const rule = projectFiles(project)
			.inPath('src/**/*.ts')
			.should()
			.adhereTo((file) => !file.name.includes('-'), 'file names have no dashes');

		expect(await failureMessage(rule)).toBe(
			[
				'Architecture rule failed with 1 violation',
				'',
				"Rule:     files in path 'src/**/*.ts' should adhere to 'file names have no dashes'",
				`Compiled: ${compiled('src/**/*.ts')}`,
				'',
				`1. ${P}src/services/order-service.ts`,
				'',
				NOTE,
			].join('\n')
		);
	});

	it('slices: the slice dependency, then the imports behind it', async () => {
		const rule = projectSlices(project)
			.definedBy('src/(**)/')
			.shouldNot()
			.containDependency('ui', 'db');

		expect(await failureMessage(rule)).toBe(
			[
				'Architecture rule failed with 1 violation',
				'',
				"Rule:     slices defined by 'src/(**)/' should not contain a dependency from 'ui' to 'db'",
				String.raw`Compiled: 'src/(**)/' = /^src\/([^/]+)\/.*$/`,
				'',
				'1. ui → db',
				`   ${P}src/ui/orders.ts:1:1 → ${P}src/db/db.ts   import '../db/db'`,
				`   ${P}src/ui/orders.ts:4:29 → ${P}src/db/users.ts   import('../db/users')`,
				'',
				NOTE,
			].join('\n')
		);
	});

	it('empty test of a slice rule: a slice pattern that puts no file into a slice', async () => {
		const rule = projectSlices(project)
			.definedBy('srcc/(**)/')
			.shouldNot()
			.containDependency('ui', 'db');

		expect(await failureMessage(rule)).toContain(
			[
				'',
				"1. Empty test: no file matches 'srcc/(**)/' (the files this rule checks), so it checks nothing.",
				EMPTY_TEST_ADVICE('files'),
			].join('\n')
		);
	});

	it('empty test of a slice rule: a slice name that no file is in, and the slices there are', async () => {
		const rule = projectSlices(project)
			.definedBy('src/(**)/')
			.shouldNot()
			.containDependency('ui', 'dbb');

		expect(await failureMessage(rule)).toBe(
			[
				'Architecture rule failed with 1 violation',
				'',
				"Rule:     slices defined by 'src/(**)/' should not contain a dependency from 'ui' to 'dbb'",
				String.raw`Compiled: 'src/(**)/' = /^src\/([^/]+)\/.*$/`,
				'',
				"1. Empty test: no slice matches 'dbb' (the slices this rule names), so the rule checks nothing for it.",
				"   The slices are 'cycle', 'db', 'domain', 'services', 'ui'.",
				EMPTY_TEST_ADVICE('slices'),
			].join('\n')
		);
	});

	it('class metrics: the path, the class and its value', async () => {
		const rule = metrics(project)
			.count()
			.methodCount()
			.shouldBeBelow(1)
			.because('classes here stay small');

		expect(await failureMessage(rule)).toBe(
			[
				'Architecture rule failed with 1 violation',
				'',
				'Rule:     classes should have MethodCount below 1',
				'Because:  classes here stay small',
				'',
				"1. test/failure-output/project/src/services/order-service.ts   class 'OrderService', MethodCount = 2",
				'',
				NOTE,
			].join('\n')
		);
	});

	it('LCOM metrics with a folder filter', async () => {
		const rule = metrics(project)
			.inFolder('**/services/**')
			.lcom()
			.lcom96b()
			.shouldBeBelow(0.1);

		expect(await failureMessage(rule)).toBe(
			[
				'Architecture rule failed with 1 violation',
				'',
				"Rule:     classes in folder '**/services/**' should have LCOM96b below 0.1",
				`Compiled: ${compiled('**/services/**')}`,
				'',
				"1. test/failure-output/project/src/services/order-service.ts   class 'OrderService', LCOM96b = 0.5",
				'',
				NOTE,
			].join('\n')
		);
	});

	it('file metrics', async () => {
		const rule = metrics(project).count().linesOfCode().shouldBeBelow(3);

		expect(await failureMessage(rule)).toBe(
			[
				'Architecture rule failed with 2 violations',
				'',
				'Rule:     files should have LinesOfCode below 3',
				'',
				'1. test/failure-output/project/src/domain/user.ts   LinesOfCode = 3',
				'2. test/failure-output/project/src/services/order-service.ts   LinesOfCode = 10',
				'',
				NOTE,
			].join('\n')
		);
	});

	it('distance metrics', async () => {
		const rule = metrics(project).distance().abstractness().shouldBeAbove(0.5);

		expect(await failureMessage(rule)).toBe(
			[
				'Architecture rule failed with 2 violations',
				'',
				'Rule:     files should have Abstractness above 0.5',
				'',
				'1. test/failure-output/project/src/domain/user.ts   Abstractness = 0',
				'2. test/failure-output/project/src/services/order-service.ts   Abstractness = 0',
				'',
				NOTE,
			].join('\n')
		);
	});

	it('zones', async () => {
		const rule = metrics(project).distance().notInZoneOfPain();

		expect(await failureMessage(rule)).toBe(
			[
				'Architecture rule failed with 2 violations',
				'',
				'Rule:     files should not be in the zone of pain',
				'',
				'1. test/failure-output/project/src/domain/user.ts   Abstractness = 0, Instability = 0',
				'2. test/failure-output/project/src/services/order-service.ts   Abstractness = 0, Instability = 0',
				'',
				NOTE,
			].join('\n')
		);
	});

	it('custom metrics, with a threshold and with an assertion', async () => {
		const fields = metrics(project).customMetric(
			'fieldCount',
			'number of fields',
			(classInfo) => classInfo.fields.length
		);

		expect(await failureMessage(fields.shouldBeBelow(1))).toBe(
			[
				'Architecture rule failed with 1 violation',
				'',
				'Rule:     classes should have fieldCount below 1',
				'',
				"1. test/failure-output/project/src/services/order-service.ts   class 'OrderService', fieldCount = 2",
				'',
				NOTE,
			].join('\n')
		);
		expect(
			await failureMessage(fields.shouldSatisfy((value) => value < 1))
		).toContain(
			[
				'Rule:     classes should satisfy the custom assertion on fieldCount',
				'',
				"1. test/failure-output/project/src/services/order-service.ts   class 'OrderService', fieldCount = 2",
			].join('\n')
		);
	});

	it('distance and zone rules: the rule names the files it checks', async () => {
		// As in earlier versions, the filters of metrics() narrow summary() and
		// exportAsHTML() only; distance().inFolder() narrows the rule.
		const unfiltered = metrics(project)
			.inFolder('**/domain/**')
			.distance()
			.abstractness()
			.shouldBeAbove(0.5);
		const folder = metrics(project)
			.distance()
			.inFolder('src/domain')
			.notInZoneOfPain();

		expect(await failureMessage(unfiltered)).toContain(
			[
				'Architecture rule failed with 2 violations',
				'',
				'Rule:     files should have Abstractness above 0.5',
				'',
				'1. test/failure-output/project/src/domain/user.ts   Abstractness = 0',
				'2. test/failure-output/project/src/services/order-service.ts   Abstractness = 0',
				'',
			].join('\n')
		);
		expect(await failureMessage(folder)).toContain(
			[
				'Architecture rule failed with 1 violation',
				'',
				"Rule:     files in folder 'src/domain' should not be in the zone of pain",
				'',
				'1. test/failure-output/project/src/domain/user.ts   Abstractness = 0, Instability = 0',
				'',
			].join('\n')
		);
	});

	it('empty test of a distance rule in a project without classes or interfaces', async () => {
		const rule = metrics(projectWithoutTypes)
			.distance()
			.inFolder('src/nope')
			.abstractness()
			.shouldBeAbove(0.5);

		expect(await failureMessage(rule)).toBe(
			[
				'Architecture rule failed with 1 violation',
				'',
				"Rule:     files in folder 'src/nope' should have Abstractness above 0.5",
				'',
				"1. Empty test: no file with a class or interface matches 'src/nope' (the files this rule checks), so it checks nothing.",
				EMPTY_TEST_ADVICE('files with classes or interfaces'),
			].join('\n')
		);
	});

	it('empty test of a distance rule: no file is in the folder', async () => {
		const rule = metrics(project)
			.distance()
			.inFolder('src/domainn')
			.notInZoneOfPain();

		expect(await failureMessage(rule)).toBe(
			[
				'Architecture rule failed with 1 violation',
				'',
				"Rule:     files in folder 'src/domainn' should not be in the zone of pain",
				'',
				"1. Empty test: no file with a class or interface matches 'src/domainn' (the files this rule checks), so it checks nothing.",
				EMPTY_TEST_ADVICE('files with classes or interfaces'),
			].join('\n')
		);
	});

	it('empty test of a distance rule: the folder is a glob', async () => {
		const rule = metrics(project)
			.distance()
			.inFolder('src/domain/**')
			.notInZoneOfPain();

		expect(await failureMessage(rule)).toBe(
			[
				'Architecture rule failed with 1 violation',
				'',
				"Rule:     files in folder 'src/domain/**' should not be in the zone of pain",
				'',
				"1. Empty test: no file with a class or interface matches 'src/domain/**' (the files this rule checks), so it checks nothing.",
				'   This check is deliberate: a rule that selects no files with classes or interfaces always passes and protects nothing.',
				"   distance().inFolder() matches a part of the file path, not a glob, so 'src/domain/**' selects no file: write 'src/domain' instead.",
				'   If the selection is meant to be empty, or you have another clear reason, you can turn this check off with { allowEmptyTests: true }.',
			].join('\n')
		);
	});

	it('empty test of a distance rule: the file is a glob', async () => {
		const rule = metrics(project)
			.distance()
			.forFile('*-service.ts')
			.abstractness()
			.shouldBeAbove(0.5);

		expect(await failureMessage(rule)).toContain(
			"   distance().forFile() matches a part of the file path, not a glob, so '*-service.ts' selects no file: write it without wildcards."
		);
	});

	it('empty test of a zone rule in a project without classes or interfaces', async () => {
		const rule = metrics(projectWithoutTypes).distance().notInZoneOfPain();

		expect(await failureMessage(rule)).toContain(
			'1. Empty test: this rule found no files with classes or interfaces to check, so it checks nothing.'
		);
	});

	it('custom checkables: their own message, or their fields', async () => {
		class Odd implements Violation {
			constructor(readonly file = 'x.ts') {}
		}
		const custom: Checkable = {
			check: async () => [{ message: 'custom problem' } as Violation, new Odd()],
		};

		expect(await failureMessage(custom)).toBe(
			[
				'Architecture rule failed with 2 violations',
				'',
				'1. custom problem',
				'2. Odd {"file":"x.ts"}',
				'',
				NOTE,
			].join('\n')
		);
	});

	it('reaches the test framework through toPassAsync, without escape codes', async () => {
		const rule = projectFiles(project)
			.inFolder('src/ui/**')
			.shouldNot()
			.dependOnFiles()
			.inFolder('src/db/**')
			.because('the UI reaches the database only through services');

		const error = await expect(rule)
			.toPassAsync()
			.then(() => undefined)
			.catch((caught: Error) => caught);

		expect(error).toBeDefined();
		expect(error!.message).toContain(
			"Rule:     files in folder 'src/ui/**' should not depend on files in folder 'src/db/**'"
		);
		expect(error!.message).toContain(
			'Because:  the UI reaches the database only through services'
		);
		expect(error!.message).toContain(
			`1. ${P}src/ui/orders.ts:1:1 → ${P}src/db/db.ts   import '../db/db'`
		);
		expect(error!.message).toContain(NOTE);
		expect(error!.message).not.toContain('\x1b[');
	});
});
