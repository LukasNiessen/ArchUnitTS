import * as fs from 'fs';
import * as path from 'path';
import { Violation } from '../common/assertion';
import { UserError } from '../common/error/errors';
import {
	Checkable,
	CheckOptions,
	describeRule,
	RuleDescription,
} from '../common/fluentapi';
import { ResultFactory } from '../testing/common/result-factory';
import { ViolationFactory } from '../testing/common/violation-factory';

/**
 * Options for a JUnit architecture report.
 *
 * @category Reporting
 */
export interface JunitReportOptions {
	/**
	 * Name of the generated test suite. Defaults to `ArchUnitTS`.
	 */
	name?: string;
	/**
	 * JUnit `classname` used when a rule does not set its own.
	 * Defaults to `archunit`.
	 */
	classname?: string;
	/**
	 * File written by `export()` when no path is passed to that call.
	 */
	outputPath?: string;
	/**
	 * Options forwarded to every rule `check()` call.
	 */
	checkOptions?: CheckOptions;
	/**
	 * Timestamp stored on the test suite. Defaults to the time the report is built.
	 */
	timestamp?: Date;
	/**
	 * Throw after the report file is written when any rule fails or errors.
	 * Defaults to false so the XML artifact is available to CI even when the
	 * caller decides how to fail the job.
	 */
	failOnViolation?: boolean;
}

/**
 * One architecture rule after it has been executed.
 *
 * @category Reporting
 */
export interface JunitTestCaseResult {
	name: string;
	classname: string;
	timeSeconds: number;
	status: 'passed' | 'failed' | 'error';
	message?: string;
	type?: string;
	details?: string;
}

/**
 * Summary returned after a JUnit report is built.
 *
 * @category Reporting
 */
export interface JunitReportResult {
	xml: string;
	outputPath?: string;
	tests: number;
	failures: number;
	errors: number;
	timeSeconds: number;
	cases: JunitTestCaseResult[];
}

interface RegisteredRule {
	name: string;
	rule: Checkable;
	classname?: string;
}

const DEFAULT_SUITE_NAME = 'ArchUnitTS';
const DEFAULT_CLASSNAME = 'archunit';

const ESC = String.fromCharCode(27);
const BEL = String.fromCharCode(7);
const CSI_ANSI_PATTERN = new RegExp(`${ESC}\\[[0-9;?]*[ -/]*[@-~]`, 'g');
const OSC_ANSI_PATTERN = new RegExp(
	`${ESC}\\][^${BEL}${ESC}]*(?:${BEL}|${ESC}\\\\)`,
	'g'
);

/**
 * Runs architecture rules and renders the outcome as JUnit XML.
 *
 * Each rule becomes one `testcase`. Violations are reported as `failure`
 * entries and unexpected exceptions as `error` entries.
 *
 * @example
 * ```typescript
 * await junitReport({ outputPath: 'reports/archunit-junit.xml' })
 *   .add(
 *     'services must not depend on controllers',
 *     projectFiles().inFolder('services').shouldNot().dependOnFiles().inFolder('controllers')
 *   )
 *   .export();
 * ```
 *
 * @category Reporting
 */
export class JunitReportBuilder {
	private readonly rules: RegisteredRule[] = [];

	constructor(private readonly options: JunitReportOptions = {}) {}

	/**
	 * Register a named architecture rule.
	 *
	 * @param name - JUnit testcase name shown in CI.
	 * @param rule - Any checkable architecture rule.
	 * @param classname - JUnit classname for this rule. Falls back to the report classname.
	 */
	public add(name: string, rule: Checkable, classname?: string): this {
		const trimmedName = name.trim();
		if (trimmedName.length === 0) {
			throw new UserError('JUnit report rule name must not be empty');
		}
		if (!rule || typeof rule.check !== 'function') {
			throw new UserError(
				`JUnit report rule "${trimmedName}" must be a checkable architecture rule`
			);
		}

		this.rules.push({ name: trimmedName, rule, classname });
		return this;
	}

	/**
	 * Execute every registered rule and build the JUnit XML document.
	 */
	public async run(): Promise<JunitReportResult> {
		const cases: JunitTestCaseResult[] = [];

		for (const registered of this.rules) {
			cases.push(await this.execute(registered));
		}

		const failures = cases.filter((entry) => entry.status === 'failed').length;
		const errors = cases.filter((entry) => entry.status === 'error').length;
		const timeSeconds = roundSeconds(
			cases.reduce((total, entry) => total + entry.timeSeconds, 0)
		);

		return {
			xml: renderJunitXml(cases, {
				name: this.options.name?.trim() || DEFAULT_SUITE_NAME,
				timestamp: this.options.timestamp ?? new Date(),
				tests: cases.length,
				failures,
				errors,
				timeSeconds,
			}),
			tests: cases.length,
			failures,
			errors,
			timeSeconds,
			cases,
		};
	}

	/**
	 * Execute the rules and return the JUnit XML document.
	 */
	public async toXml(): Promise<string> {
		return (await this.run()).xml;
	}

	/**
	 * Execute the rules and write a JUnit XML file.
	 * Creates parent directories when they do not exist.
	 */
	public async export(outputPath?: string): Promise<JunitReportResult> {
		const target = (outputPath ?? this.options.outputPath)?.trim();
		if (!target) {
			throw new UserError('JUnit report output path must be set');
		}

		const result = await this.run();
		writeReport(target, result.xml);

		if (this.options.failOnViolation && (result.failures > 0 || result.errors > 0)) {
			throw new UserError(
				`JUnit report written to ${target} with ${result.failures} failing rule(s) and ${result.errors} error(s)`
			);
		}

		return { ...result, outputPath: target };
	}

	private async execute(registered: RegisteredRule): Promise<JunitTestCaseResult> {
		const startedAt = Date.now();
		const testCase = {
			name: registered.name,
			classname:
				registered.classname?.trim() ||
				this.options.classname?.trim() ||
				DEFAULT_CLASSNAME,
		};

		try {
			const violations = await registered.rule.check(this.options.checkOptions);
			const elapsed = elapsedSeconds(startedAt);

			if (violations.length === 0) {
				return { ...testCase, timeSeconds: elapsed, status: 'passed' };
			}

			const rule = describeRule(registered.rule);
			const described = describeViolations(violations, rule);
			return {
				...testCase,
				timeSeconds: elapsed,
				status: 'failed',
				type: 'ArchitectureViolation',
				message: described.message,
				details: described.details,
			};
		} catch (error) {
			const described = describeError(error);
			return {
				...testCase,
				timeSeconds: elapsedSeconds(startedAt),
				status: 'error',
				type: described.type,
				message: described.message,
				details: described.details,
			};
		}
	}
}

/**
 * Start a JUnit XML report for architecture rules.
 *
 * @param options - Suite name, output path, check options, and failure behavior.
 * @returns A builder that accepts named rules and writes `testsuites` XML.
 *
 * @example
 * ```typescript
 * await junitReport({ outputPath: 'reports/archunit-junit.xml', failOnViolation: true })
 *   .add('no cycles', projectFiles().inFolder('src/**').should().haveNoCycles())
 *   .export();
 * ```
 *
 * @category Reporting
 */
export function junitReport(options?: JunitReportOptions): JunitReportBuilder {
	return new JunitReportBuilder(options);
}

function describeViolations(
	violations: Violation[],
	rule?: RuleDescription
): { message: string; details: string } {
	const testViolations = violations.map((violation) => {
		const formatted = ViolationFactory.from(violation, rule?.projectRoot);
		const ownMessage = readViolationMessage(violation);
		const message = sanitizeXmlText(stripAnsi(formatted.message));
		if (ownMessage && !message.includes(ownMessage)) {
			return { ...formatted, message: `${message}\n${ownMessage}` };
		}
		return { ...formatted, message };
	});

	const details = sanitizeXmlText(
		stripAnsi(ResultFactory.result(false, testViolations, rule).message())
	);
	const firstViolation = firstNonEmptyLine(testViolations[0]?.message ?? '');
	const message = firstViolation
		? testViolations.length === 1
			? firstViolation
			: `${testViolations.length} violations (first: ${firstViolation})`
		: (firstNonEmptyLine(details) ?? 'Architecture rule failed');

	return { message, details };
}

function readViolationMessage(violation: Violation): string | undefined {
	if (!('message' in violation)) {
		return undefined;
	}

	const message = (violation as { message?: unknown }).message;
	if (typeof message !== 'string') {
		return undefined;
	}

	const stripped = sanitizeXmlText(stripAnsi(message)).trim();
	return stripped.length > 0 ? stripped : undefined;
}

function describeError(error: unknown): {
	type: string;
	message: string;
	details: string;
} {
	if (error instanceof Error) {
		const message =
			sanitizeXmlText(stripAnsi(error.message)) || error.name || 'Error';
		const details = sanitizeXmlText(stripAnsi(error.stack || message));
		return { type: error.name || 'Error', message, details };
	}

	const message = sanitizeXmlText(stripAnsi(String(error)));
	return { type: 'Error', message, details: message };
}

function renderJunitXml(
	cases: JunitTestCaseResult[],
	suite: {
		name: string;
		timestamp: Date;
		tests: number;
		failures: number;
		errors: number;
		timeSeconds: number;
	}
): string {
	const attributes = [
		`name="${escapeXml(suite.name)}"`,
		`tests="${suite.tests}"`,
		`failures="${suite.failures}"`,
		`errors="${suite.errors}"`,
		`skipped="0"`,
		`time="${formatSeconds(suite.timeSeconds)}"`,
		`timestamp="${suite.timestamp.toISOString()}"`,
	].join(' ');

	const testCases = cases.map(renderTestCase).join('\n');
	const body = testCases.length > 0 ? `\n${testCases}\n  ` : '';

	return `<?xml version="1.0" encoding="UTF-8"?>
<testsuites name="${escapeXml(suite.name)}" tests="${suite.tests}" failures="${suite.failures}" errors="${suite.errors}" time="${formatSeconds(suite.timeSeconds)}">
  <testsuite ${attributes}>${body}</testsuite>
</testsuites>
`;
}

function renderTestCase(testCase: JunitTestCaseResult): string {
	const open = `    <testcase classname="${escapeXml(testCase.classname)}" name="${escapeXml(testCase.name)}" time="${formatSeconds(testCase.timeSeconds)}"`;

	if (testCase.status === 'passed') {
		return `${open}/>`;
	}

	const tag = testCase.status === 'error' ? 'error' : 'failure';
	const message = escapeXml(testCase.message ?? '');
	const type = escapeXml(testCase.type ?? tag);
	const details = wrapCdata(testCase.details ?? testCase.message ?? '');

	return `${open}>
      <${tag} message="${message}" type="${type}">${details}</${tag}>
    </testcase>`;
}

function wrapCdata(value: string): string {
	const safe = sanitizeXmlText(value).replace(/]]>/g, ']]]]><![CDATA[>');
	return `<![CDATA[${safe}]]>`;
}

function escapeXml(value: string): string {
	return sanitizeXmlText(value)
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&apos;');
}

function stripAnsi(value: string): string {
	return value.replace(OSC_ANSI_PATTERN, '').replace(CSI_ANSI_PATTERN, '');
}

/**
 * Removes control characters that are illegal in XML 1.0 even inside CDATA sections,
 * keeping tabs, line feeds, and carriage returns intact.
 */
function sanitizeXmlText(value: string): string {
	let result = '';
	for (let i = 0; i < value.length; i++) {
		const code = value.charCodeAt(i);
		if (
			code === 0x09 ||
			code === 0x0a ||
			code === 0x0d ||
			(code >= 0x20 && code !== 0xfffe && code !== 0xffff)
		) {
			result += value[i];
		}
	}
	return result;
}

function firstNonEmptyLine(value: string): string | undefined {
	return value
		.split(/\r?\n/)
		.map((entry) => entry.trim())
		.find((entry) => entry.length > 0);
}

function elapsedSeconds(startedAt: number): number {
	return roundSeconds(Math.max(0, Date.now() - startedAt) / 1000);
}

function roundSeconds(seconds: number): number {
	return Math.round(seconds * 1000) / 1000;
}

function formatSeconds(seconds: number): string {
	return roundSeconds(seconds).toFixed(3);
}

function writeReport(outputPath: string, content: string): void {
	const dir = path.dirname(outputPath);
	if (dir && dir !== '.' && !fs.existsSync(dir)) {
		fs.mkdirSync(dir, { recursive: true });
	}
	fs.writeFileSync(outputPath, content, 'utf8');
}
