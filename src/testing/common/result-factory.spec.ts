import { ResultFactory, TestViolation } from './result-factory';
import { EmptyTestViolation } from '../../common/assertion';

const NOTE =
	'Architecture rules record deliberate design decisions, so usually the right fix is to change the code. Edit, skip or loosen this rule only if your task includes that, or if you are sure the rule itself is wrong or outdated. Changing or working around a rule just to make the tests pass or to get unblocked is never the right fix.';

describe('ResultFactory', () => {
	beforeEach(() => {
		// Mock stdout.isTTY to true to enable colors in tests
		Object.defineProperty(process.stdout, 'isTTY', {
			value: true,
			configurable: true,
		});
		delete process.env.NO_COLOR;
		delete process.env.CI;
		delete process.env.FORCE_COLOR;
	});

	describe('result', () => {
		it('should return passing result when no violations', () => {
			const result = ResultFactory.result(false, []);

			expect(result.pass).toBe(true);
			expect(result.message()).toContain('Architecture rule validation passed');
			expect(result.message()).not.toContain('expected to not pass');
		});

		it('should return passing result with shouldNotPass message when shouldNotPass is true', () => {
			const result = ResultFactory.result(true, []);

			expect(result.pass).toBe(true);
			expect(result.message()).toContain('expected to not pass');
		});

		it('should return failing result with single violation', () => {
			const violations: TestViolation[] = [
				{
					message: 'Test violation message',
					details: { type: 'test' },
				},
			];

			const result = ResultFactory.result(false, violations);

			expect(result.pass).toBe(false);
			expect(result.message()).toContain(
				'Architecture rule failed with 1 violation'
			);
			expect(result.message()).toContain('1.');
			expect(result.message()).toContain('Test violation message');
		});

		it('should return failing result with multiple violations', () => {
			const violations: TestViolation[] = [
				{
					message: 'First violation',
					details: { type: 'test1' },
				},
				{
					message: 'Second violation',
					details: { type: 'test2' },
				},
				{
					message: 'Third violation',
					details: { type: 'test3' },
				},
			];

			const result = ResultFactory.result(false, violations);

			expect(result.pass).toBe(false);
			expect(result.message()).toContain(
				'Architecture rule failed with 3 violations'
			);
			expect(result.message()).toContain('1.');
			expect(result.message()).toContain('First violation');
			expect(result.message()).toContain('2.');
			expect(result.message()).toContain('Second violation');
			expect(result.message()).toContain('3.');
			expect(result.message()).toContain('Third violation');
		});

		it('should format violation numbers and messages correctly', () => {
			const violations: TestViolation[] = [
				{
					message: 'Test message',
					details: {},
				},
			];

			const result = ResultFactory.result(false, violations);
			const message = result.message();

			// Should contain ANSI color codes for formatting
			expect(message).toContain('\x1b['); // Some ANSI code should be present
		});
	});

	describe('error', () => {
		it('should return error result with formatted message', () => {
			const result = ResultFactory.error('Something went wrong');

			expect(result.pass).toBe(false);
			expect(result.message()).toContain('Error: Something went wrong');
			expect(result.message()).toContain('\x1b['); // Should contain ANSI color codes
		});

		it('should format error messages in red bold', () => {
			const result = ResultFactory.error('Test error');

			const message = result.message();
			expect(message).toContain('\x1b[1m'); // Bold
			expect(message).toContain('\x1b[31m'); // Red
			expect(message).toContain('Error: Test error');
		});
	});

	describe('without colors', () => {
		beforeEach(() => {
			process.env.NO_COLOR = '1';
		});

		it('should work without color formatting', () => {
			const violations: TestViolation[] = [
				{
					message: 'Test violation',
					details: {},
				},
			];

			const result = ResultFactory.result(false, violations);

			expect(result.pass).toBe(false);
			expect(result.message()).toContain(
				'Architecture rule failed with 1 violation'
			);
			expect(result.message()).toContain('Test violation');
			expect(result.message()).not.toContain('\x1b['); // No ANSI codes
		});

		it('should state the rule, its reason and its compiled patterns before the violations', () => {
			const result = ResultFactory.result(
				false,
				[
					{
						message: "src/ui/a.ts:1:1 → src/db/b.ts   import '../db/b'",
						details: {},
					},
				],
				{
					rule: "files in folder 'src/ui/**' should not depend on files in folder 'src/db/**'",
					reason: 'the UI goes through services\nwhich check permissions',
					compiledPatterns: [
						{ pattern: 'src/ui/**', regExp: /^src\/ui/ },
						{ pattern: 'src/db/**', regExp: /^src\/db/ },
					],
				}
			);

			expect(result.message()).toBe(
				[
					'Architecture rule failed with 1 violation',
					'',
					"Rule:     files in folder 'src/ui/**' should not depend on files in folder 'src/db/**'",
					'Because:  the UI goes through services',
					'          which check permissions',
					"Compiled: 'src/ui/**' = /^src\\/ui/",
					"          'src/db/**' = /^src\\/db/",
					'',
					"1. src/ui/a.ts:1:1 → src/db/b.ts   import '../db/b'",
					'',
					NOTE,
				].join('\n')
			);
		});

		it('should indent the further lines of a violation under its text', () => {
			const violations: TestViolation[] = Array.from(
				{ length: 10 },
				(_, index) => ({
					message: `first ${index + 1}\nsecond ${index + 1}`,
					details: {},
				})
			);

			const lines = ResultFactory.result(false, violations).message().split('\n');

			expect(lines).toContain('1. first 1');
			expect(lines).toContain('   second 1');
			expect(lines).toContain('10. first 10');
			expect(lines).toContain('    second 10');
		});

		it('should print the closing note once, and not for empty tests alone', () => {
			const empty = new EmptyTestViolation(['src/nothing/**']);
			const emptyOnly = ResultFactory.result(false, [
				{ message: 'Empty test: ...', details: empty },
			]).message();
			const mixed = ResultFactory.result(false, [
				{ message: 'Empty test: ...', details: empty },
				{ message: 'a violation', details: {} },
				{ message: 'another violation', details: {} },
			]).message();

			expect(emptyOnly).not.toContain(NOTE);
			expect(mixed.split(NOTE)).toHaveLength(2);
			expect(mixed.endsWith(NOTE)).toBe(true);
		});

		it('should format error without colors', () => {
			const result = ResultFactory.error('Test error');

			expect(result.pass).toBe(false);
			expect(result.message()).toBe('Error: Test error');
		});
	});
});
