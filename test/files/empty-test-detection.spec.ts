import { EmptyTestViolation } from '../../src/common/assertion';
import { projectFiles } from '../../src/files';
import path from 'path';

describe('Empty Test Detection', () => {
	const tsConfigPath = path.join(
		__dirname,
		'integration',
		'samples',
		'namingsample',
		'tsconfig.json'
	);

	describe('when no files match patterns', () => {
		it('should detect empty test by default', async () => {
			const violations = await projectFiles(tsConfigPath)
				.inFolder('nonexistent-folder')
				.should()
				.haveName('*.ts')
				.check();

			expect(violations).toHaveLength(1);
			expect(violations[0]).toBeInstanceOf(EmptyTestViolation);

			const emptyTestViolation = violations[0] as EmptyTestViolation;
			//expect(emptyTestViolation.patterns).toEqual([
			//	expect.stringMatching(/nonexistent-folder/),
			//]);
			expect(emptyTestViolation.message).toBe(
				"No file matches 'nonexistent-folder' (the files this rule checks), so this rule checks nothing"
			);
		});
		it('should detect empty test with filename regex matching', async () => {
			const violations = await projectFiles(tsConfigPath)
				.withName('nonexistent-pattern-.*')
				.should()
				.haveName(/.*Service\.ts/)
				.check();

			expect(violations).toHaveLength(1);
			expect(violations[0]).toBeInstanceOf(EmptyTestViolation);
		});

		it('should detect empty test with enhanced pattern methods', async () => {
			const violations = await projectFiles(tsConfigPath)
				.inFolder('nonexistent')
				.should()
				.beInPath('src/nonexistent/File.ts')
				.check();

			expect(violations).toHaveLength(1);
			expect(violations[0]).toBeInstanceOf(EmptyTestViolation);
		});
	});

	describe('when allowEmptyTests option is used', () => {
		it('should not create violations when allowEmptyTests is true', async () => {
			const violations = await projectFiles(tsConfigPath)
				.inFolder('nonexistent-folder')
				.should()
				.haveName('*.ts')
				.check({ allowEmptyTests: true });

			expect(violations).toHaveLength(0);
		});
		it('should not create violations for filename regex when allowEmptyTests is true', async () => {
			const violations = await projectFiles(tsConfigPath)
				.withName('nonexistent-pattern-.*')
				.should()
				.haveName(/.*Service\.ts/)
				.check({ allowEmptyTests: true });

			expect(violations).toHaveLength(0);
		});

		it('should not create violations for enhanced patterns when allowEmptyTests is true', async () => {
			const violations = await projectFiles(tsConfigPath)
				.inFolder('nonexistent')
				.should()
				.beInPath('src/nonexistent/File.ts')
				.check({ allowEmptyTests: true });

			expect(violations).toHaveLength(0);
		});
	});

	describe('when files do match patterns', () => {
		it('should not create empty test violations when files are found', async () => {
			const violations = await projectFiles(tsConfigPath)
				.inFolder('src/controllers/**')
				.should()
				.haveName('*.ts')
				.check();

			// Should only contain file pattern violations, no empty test violations
			expect(violations).not.toContain(expect.any(EmptyTestViolation));
		});

		it('should work normally with existing files regardless of allowEmptyTests option', async () => {
			const violationsDefault = await projectFiles(tsConfigPath)
				.inFolder('src/controllers/**')
				.should()
				.haveName('Service*')
				.check();

			const violationsWithOption = await projectFiles(tsConfigPath)
				.inFolder('src/controllers/**')
				.should()
				.haveName('Service*')
				.check({ allowEmptyTests: true });

			// Both should have the same violations (no empty test violations)
			expect(violationsDefault).toEqual(violationsWithOption);
			expect(violationsDefault).not.toContain(expect.any(EmptyTestViolation));
		});
	});

	describe('with negated conditions', () => {
		it('should detect empty tests with shouldNot conditions', async () => {
			const violations = await projectFiles(tsConfigPath)
				.inFolder('nonexistent-folder')
				.shouldNot()
				.haveName('*.ts')
				.check();

			expect(violations).toHaveLength(1);
			expect(violations[0]).toBeInstanceOf(EmptyTestViolation);
		});

		it('should allow empty tests with shouldNot when option is set', async () => {
			const violations = await projectFiles(tsConfigPath)
				.inFolder('nonexistent-folder')
				.shouldNot()
				.haveName('*.ts')
				.check({ allowEmptyTests: true });

			expect(violations).toHaveLength(0);
		});
	});

	describe('cycle rules', () => {
		it('fail when no file is in the folder', async () => {
			const violations = await projectFiles(tsConfigPath)
				.inFolder('src/controllerz/**')
				.should()
				.haveNoCycles()
				.check();

			expect(violations).toHaveLength(1);
			expect(violations[0]).toBeInstanceOf(EmptyTestViolation);
			expect((violations[0] as EmptyTestViolation).message).toBe(
				"No file matches 'src/controllerz/**' (the files this rule checks), so this rule checks nothing"
			);
		});

		it('pass for a folder whose files only depend on files outside of it', async () => {
			// src/controllers/Controller.ts and src/services/Service.ts import each
			// other, a cycle that leaves the folder
			const violations = await projectFiles(tsConfigPath)
				.inFolder('src/controllers/**')
				.should()
				.haveNoCycles()
				.check();

			expect(violations).toEqual([]);
		});

		it('still find the cycles of a folder that has files', async () => {
			const violations = await projectFiles(tsConfigPath)
				.inFolder('src/**')
				.should()
				.haveNoCycles()
				.check();

			expect(violations.length).toBeGreaterThan(0);
			expect(violations).not.toContainEqual(expect.any(EmptyTestViolation));
		});

		it('pass with allowEmptyTests', async () => {
			const violations = await projectFiles(tsConfigPath)
				.inFolder('src/controllerz/**')
				.should()
				.haveNoCycles()
				.check({ allowEmptyTests: true });

			expect(violations).toEqual([]);
		});
	});

	describe('custom empty test violation messages', () => {
		it('should create EmptyTestViolation with default message', async () => {
			const violations = await projectFiles(tsConfigPath)
				.inFolder('nonexistent')
				.should()
				.haveName('*.ts')
				.check();

			expect(violations).toHaveLength(1);
			const violation = violations[0] as EmptyTestViolation;
			expect(violation.message).toBe(
				"No file matches 'nonexistent' (the files this rule checks), so this rule checks nothing"
			);
			//expect(violation.patterns).toEqual([expect.stringMatching(/nonexistent/)]);
		});
	});
});
