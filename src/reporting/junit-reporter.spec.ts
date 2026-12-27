import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { EmptyTestViolation } from '../common/assertion/EmptyTestViolation';
import { Checkable } from '../common/fluentapi';
import { UserError } from '../common/error/errors';
import { projectFiles } from '../files';
import { junitReport } from './junit-reporter';

const timestamp = new Date('2026-12-03T11:00:00.000Z');

describe('junitReport', () => {
	it('writes a passing and a failing rule into JUnit XML', async () => {
		const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'archunit-junit-'));
		const outputPath = path.join(directory, 'reports', 'archunit.xml');

		try {
			const result = await junitReport({
				name: 'Architecture',
				timestamp,
				classname: 'archunit.rules',
			})
				.add('domain stays isolated', passingRule())
				.add(
					'services <controllers> & "ui"',
					failingRule('files <controllers> & "ui" must stay separate')
				)
				.export(`  ${outputPath}  `);

			const xml = fs.readFileSync(outputPath, 'utf8');

			expect(result.tests).toBe(2);
			expect(result.failures).toBe(1);
			expect(result.errors).toBe(0);
			expect(result.outputPath).toBe(outputPath);
			expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
			expect(xml).toContain(
				'<testsuites name="Architecture" tests="2" failures="1" errors="0"'
			);
			expect(xml).toContain('timestamp="2026-12-03T11:00:00.000Z"');
			expect(xml).toContain(
				'<testcase classname="archunit.rules" name="domain stays isolated"'
			);
			expect(xml).toContain(
				'name="services &lt;controllers&gt; &amp; &quot;ui&quot;"'
			);
			expect(xml).toContain('type="ArchitectureViolation"');
			expect(xml).toContain('files <controllers> & "ui" must stay separate');
			expect(xml).not.toContain('\u001b[');
		} finally {
			fs.rmSync(directory, { recursive: true, force: true });
		}
	});

	it('includes rule description, because reason, compiled patterns, and actionable failure message', async () => {
		const tsConfig = path.resolve(
			__dirname,
			'..',
			'..',
			'test',
			'failure-output',
			'project',
			'tsconfig.json'
		);
		const rule = projectFiles(tsConfig)
			.inFolder('src/ui/**')
			.shouldNot()
			.dependOnFiles()
			.inFolder('src/db/**')
			.because('the UI must go through services');

		const result = await junitReport({ timestamp, name: 'Architecture' })
			.add('ui does not touch db', rule)
			.run();

		expect(result.failures).toBe(1);
		expect(result.cases[0].message).toContain('orders.ts');
		expect(result.cases[0].message).toContain('db.ts');
		expect(result.xml).toContain("Rule:     files in folder 'src/ui/**'");
		expect(result.xml).toContain('Because:  the UI must go through services');
		expect(result.xml).toContain("Compiled: 'src/ui/**'");
	});

	it('reports a thrown check as a testcase error and keeps later rules', async () => {
		const xml = await junitReport({ timestamp, name: 'Architecture' })
			.add('broken rule', errorRule(new TypeError('graph <extract> failed')))
			.add('still runs', passingRule())
			.toXml();

		expect(xml).toContain('tests="2" failures="0" errors="1"');
		expect(xml).toContain(
			'<error message="graph &lt;extract&gt; failed" type="TypeError">'
		);
		expect(xml).toContain('name="still runs"');
	});

	it('splits CDATA terminators and strips ANSI and illegal XML 1.0 control characters', async () => {
		const controlText = `bad\u0000null\u0007bell\u001b]8;;https://example.com\u0007link\u001b]8;;\u0007 ]]> ok`;
		const xml = await junitReport({ timestamp, classname: '   ' })
			.add(`cdata\u0000name`, failingRule(controlText), '   ')
			.toXml();

		expect(xml).toContain('classname="archunit"');
		expect(xml).toContain('name="cdataname"');
		expect(xml).toContain('badnullbelllink ]]]]><![CDATA[> ok');
		expect(xml).not.toContain(']]> ok');
		expect(xml).not.toContain('\u0000');
		expect(xml).not.toContain('\u0007');
		expect(xml).not.toContain('\u001b');
	});

	it('writes an empty suite when no rules are registered', async () => {
		const xml = await junitReport({ timestamp, name: 'Architecture' }).toXml();

		expect(xml).toContain('tests="0" failures="0" errors="0"');
		expect(xml).toContain('<testsuite name="Architecture"');
		expect(xml).not.toContain('<testcase');
	});

	it('forwards check options to each rule', async () => {
		const seen: Array<unknown> = [];
		const rule: Checkable = {
			async check(options) {
				seen.push(options);
				return [];
			},
		};

		await junitReport({
			timestamp,
			checkOptions: { allowEmptyTests: true },
		})
			.add('optional rule', rule)
			.toXml();

		expect(seen).toEqual([{ allowEmptyTests: true }]);
	});

	it('throws after writing the file when failOnViolation is set', async () => {
		const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'archunit-junit-'));
		const outputPath = path.join(directory, 'junit.xml');

		try {
			await expect(
				junitReport({ timestamp, failOnViolation: true })
					.add('broken', failingRule('dependency is forbidden'))
					.export(outputPath)
			).rejects.toBeInstanceOf(UserError);

			expect(fs.readFileSync(outputPath, 'utf8')).toContain(
				'dependency is forbidden'
			);
		} finally {
			fs.rmSync(directory, { recursive: true, force: true });
		}
	});

	it('rejects a missing output path, an empty rule name, and a non-checkable rule', async () => {
		await expect(junitReport().export()).rejects.toBeInstanceOf(UserError);
		await expect(junitReport().export('   ')).rejects.toBeInstanceOf(UserError);
		expect(() => junitReport().add('   ', passingRule())).toThrow(UserError);
		expect(() => junitReport().add('rule', {} as Checkable)).toThrow(UserError);
	});

	it('reports a non-error throw and violations without a usable message', async () => {
		const xml = await junitReport({ timestamp })
			.add('string failure', {
				check() {
					return Promise.reject('graph extraction failed');
				},
			})
			.add('no message', {
				async check() {
					return [{}];
				},
			})
			.add('blank message', {
				async check() {
					return [{ message: '   ' }];
				},
			})
			.add('numeric message', {
				async check() {
					return [{ message: 12 }];
				},
			})
			.add('multiple violations', {
				async check() {
					return [{ message: 'first issue' }, { message: 'second issue' }];
				},
			})
			.toXml();

		expect(xml).toContain('<error message="graph extraction failed" type="Error">');
		expect(xml).toContain('name="no message"');
		expect(xml).toContain('name="blank message"');
		expect(xml).toContain('name="numeric message"');
		expect(xml).toContain('message="2 violations (first: first issue)"');
	});
});

function passingRule(): Checkable {
	return {
		async check() {
			return [];
		},
	};
}

function failingRule(message: string): Checkable {
	return {
		async check() {
			return [new EmptyTestViolation([], message)];
		},
	};
}

function errorRule(error: Error): Checkable {
	return {
		async check() {
			throw error;
		},
	};
}
