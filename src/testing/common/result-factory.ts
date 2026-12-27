import { ColorUtils } from './color-utils';
import { EmptyTestViolation } from '../../common/assertion';
import { RuleDescription } from '../../common/fluentapi';

export interface TestResult {
	pass: boolean;
	message: () => string;
}

export interface TestViolation {
	message: string;
	details: Object;
}

/**
 * Printed after the violations of a failing rule. Whoever reads the failure, a
 * developer or a coding agent, decides between changing the code and changing the
 * rule; this says which one is usually right without forbidding the other.
 */
const CLOSING_NOTE =
	'Architecture rules record deliberate design decisions, so usually the right fix is to change the code. Edit, skip or loosen this rule only if your task includes that, or if you are sure the rule itself is wrong or outdated. Changing or working around a rule just to make the tests pass or to get unblocked is never the right fix.';

/** Width of the labels in the rule header, so their values line up. */
const LABEL_WIDTH = 'Compiled: '.length;

export class ResultFactory {
	/**
	 * @param shouldNotPass whether the assertion was negated (`.not`)
	 * @param violations the formatted violations of the rule
	 * @param rule what the rule demands and why, if the rule can describe itself
	 */
	public static result(
		shouldNotPass: boolean,
		violations: TestViolation[],
		rule?: RuleDescription
	): TestResult {
		if (violations.length > 0) {
			const count =
				violations.length === 1
					? '1 violation'
					: `${violations.length} violations`;
			const sections = [
				ColorUtils.formatErrorSummary(`Architecture rule failed with ${count}`),
			];
			if (rule) {
				sections.push(this.ruleHeader(rule));
			}
			sections.push(
				violations
					.map((violation, index) =>
						this.numbered(index + 1, violation.message)
					)
					.join('\n')
			);
			if (
				violations.some(
					(violation) => !(violation.details instanceof EmptyTestViolation)
				)
			) {
				sections.push(ColorUtils.dim(CLOSING_NOTE));
			}

			const info = sections.join('\n\n');
			return { pass: false, message: () => info };
		}

		const successMessage = shouldNotPass
			? ColorUtils.formatSuccess(
					'Architecture rule validation passed (expected to not pass)'
				)
			: ColorUtils.formatSuccess('Architecture rule validation passed');
		return { pass: true, message: () => successMessage };
	}

	public static error(message: string): TestResult {
		return { pass: false, message: () => ColorUtils.redBold(`Error: ${message}`) };
	}

	private static ruleHeader(rule: RuleDescription): string {
		const lines = [this.labeled('Rule:', rule.rule, (text) => ColorUtils.bold(text))];
		if (rule.reason) {
			lines.push(this.labeled('Because:', rule.reason, (text) => text));
		}
		if (rule.compiledPatterns.length > 0) {
			const compiled = rule.compiledPatterns
				.map((pattern) => `'${pattern.pattern}' = ${pattern.regExp.toString()}`)
				.join('\n');
			lines.push(
				this.labeled('Compiled:', compiled, (text) => ColorUtils.dim(text))
			);
		}
		return lines.join('\n');
	}

	/**
	 * A dimmed label and its value, continuation lines aligned under the value.
	 */
	private static labeled(
		label: string,
		value: string,
		style: (text: string) => string
	): string {
		return value
			.split('\n')
			.map((line, index) => {
				const prefix =
					index === 0
						? `${ColorUtils.dim(label)}${' '.repeat(LABEL_WIDTH - label.length)}`
						: ' '.repeat(LABEL_WIDTH);
				return `${prefix}${style(line)}`;
			})
			.join('\n');
	}

	/**
	 * `1. first line`, further lines indented under the text.
	 */
	private static numbered(number: number, message: string): string {
		const prefix = `${number}. `;
		return message
			.split('\n')
			.map((line, index) =>
				index === 0
					? `${ColorUtils.formatViolationNumber(prefix.trimEnd())} ${line}`
					: `${' '.repeat(prefix.length)}${line}`
			)
			.join('\n');
	}
}
