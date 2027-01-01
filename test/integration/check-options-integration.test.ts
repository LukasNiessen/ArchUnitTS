import { CheckOptions, projectFiles } from '../..';

describe('CheckOptions Integration Test', () => {
	it('should fail as an empty test without options', async () => {
		const rule = projectFiles()
			.inFolder('nonexistent-folder')
			.should()
			.haveNoCycles();

		await expect(rule).not.toPassAsync();
	});

	it('should work with combined options', async () => {
		const rule = projectFiles()
			.inFolder('nonexistent-folder')
			.should()
			.haveNoCycles();

		const options: CheckOptions = {
			allowEmptyTests: true,
			logging: { enabled: false },
		};

		await expect(rule).toPassAsync(options);
	});

	it('should work with allowEmptyTests option', async () => {
		const rule = projectFiles()
			.inFolder('completely-nonexistent')
			.should()
			.haveNoCycles();

		const options: CheckOptions = {
			allowEmptyTests: true,
		};

		await expect(rule).toPassAsync(options);
	});

	it('should work with pattern matching and options', async () => {
		const rule = projectFiles()
			.inPath('hey/nonexistent-*.ts')
			.should()
			.haveName(/.*\.ts$/);

		await expect(rule).toPassAsync({
			allowEmptyTests: true,
		});
	});
});
