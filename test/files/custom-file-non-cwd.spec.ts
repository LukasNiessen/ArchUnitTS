import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { projectFiles } from '../../src/files/fluentapi/files';

describe('projectFiles with non-cwd tsconfig', () => {
	it('populates FileInfo.content and linesOfCode when tsconfig is outside cwd', async () => {
		const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'archunit-noncwd-'));
		try {
			const subDir = path.join(tmpRoot, 'sub');
			const srcDir = path.join(subDir, 'src');
			fs.mkdirSync(srcDir, { recursive: true });
			fs.writeFileSync(
				path.join(subDir, 'tsconfig.json'),
				JSON.stringify({ include: ['src/**/*.ts'] })
			);
			fs.writeFileSync(
				path.join(srcDir, 'x.ts'),
				"import { Y } from './y';\nexport const X = Y;\n"
			);
			fs.writeFileSync(path.join(srcDir, 'y.ts'), 'export const Y = 2;\n');

			const seen: Array<{ path: string; content: string; linesOfCode: number }> =
				[];
			const violations = await projectFiles(path.join(subDir, 'tsconfig.json'))
				.inPath(/./)
				.should()
				.adhereTo((f) => {
					seen.push({
						path: f.path,
						content: f.content,
						linesOfCode: f.linesOfCode,
					});
					return f.content.includes('export const');
				}, 'must export something')
				.check({ allowEmptyTests: false });

			expect(violations).toEqual([]);
			expect(seen).toHaveLength(2);
			for (const entry of seen) {
				expect(entry.content.length).toBeGreaterThan(0);
				expect(entry.linesOfCode).toBeGreaterThanOrEqual(2);
			}
		} finally {
			fs.rmSync(tmpRoot, { recursive: true, force: true });
		}
	});

	it('populates FileInfo.content when the tsconfig is found above the working directory', async () => {
		const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'archunit-noncwd-'));
		const workingDirectory = process.cwd();
		try {
			const srcDir = path.join(tmpRoot, 'src');
			fs.mkdirSync(srcDir, { recursive: true });
			fs.writeFileSync(
				path.join(tmpRoot, 'tsconfig.json'),
				JSON.stringify({ include: ['src/**/*.ts'] })
			);
			fs.writeFileSync(path.join(srcDir, 'x.ts'), 'export const X = 1;\n');
			process.chdir(srcDir);

			const contents: string[] = [];
			const violations = await projectFiles()
				.inPath(/./)
				.should()
				.adhereTo((f) => {
					contents.push(f.content);
					return f.content.includes('export const');
				}, 'must export something')
				.check({ allowEmptyTests: false });

			expect(violations).toEqual([]);
			expect(contents).toEqual(['export const X = 1;\n']);
		} finally {
			process.chdir(workingDirectory);
			fs.rmSync(tmpRoot, { recursive: true, force: true });
		}
	});
});
