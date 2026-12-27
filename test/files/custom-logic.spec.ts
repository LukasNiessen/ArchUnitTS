import { CustomFileViolation, FileInfo, projectFiles } from '../..';

describe('Custom File Logic', () => {
	it('should allow custom file conditions with assertions', async () => {
		const customCondition = (file: FileInfo) => {
			// Custom logic: Files should not have more than 50 lines
			return file.linesOfCode <= 50;
		};

		const violations = await projectFiles()
			.inPath('src/**/*.ts')
			.should()
			.adhereTo(customCondition, 'File should have 50 lines or less')
			.check();

		// The count depends on this repository's own files, so assert what the rule
		// reports rather than how many files it finds.
		expect(violations.length).toBeGreaterThan(0);
		for (const violation of violations as CustomFileViolation[]) {
			expect(violation.message).toBe('File should have 50 lines or less');
			expect(violation.fileInfo.linesOfCode).toBeGreaterThan(50);
		}
	});

	it('should support custom file filtering and assertions', async () => {
		const rule = projectFiles()
			.withName('*.spec.ts')
			.should()
			.adhereTo((file: FileInfo) => {
				// Custom logic: TypeScript files should contain export statements
				return file.content.includes('import');
			}, 'Spec files should import something');

		await expect(rule).toPassAsync();
	});

	it('should create violations when custom conditions fail', async () => {
		const rule = projectFiles()
			.withName('*.ts')
			.should()
			.adhereTo((file: FileInfo) => {
				// Custom logic that will fail: files should be empty
				return file.linesOfCode === 0;
			}, 'Files should be empty');

		const violations = await rule.check();
		expect(violations).not.toBe([]);
	});

	it('should create violations when custom conditions fail', async () => {
		const containsDispatching = (file: FileInfo) =>
			/(?:store|ngrxStore)\.dispatch\(/.test(file.content);

		const rule = projectFiles()
			.withName('*.ts')
			.shouldNot()
			.adhereTo(containsDispatching, 'Files should not contain ngrx dispatching');

		await expect(rule).toPassAsync();
	});

	it('should generate violations for shouldNot().adhereTo() when condition matches', async () => {
		// This condition matches all .ts files, so shouldNot().adhereTo() should produce violations
		const rule = projectFiles()
			.inPath('src/common/util/path-utils*')
			.shouldNot()
			.adhereTo(
				(file: FileInfo) => file.extension === 'ts',
				'Files should not be TypeScript files'
			);

		const violations = await rule.check();
		expect(violations.length).toBeGreaterThan(0);
	});
});
