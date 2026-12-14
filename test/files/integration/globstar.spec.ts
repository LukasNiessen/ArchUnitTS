import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { projectFiles } from '../../../src/files';
import { ViolatingNode } from '../../../src/files/assertion';

describe('Project file globstars', () => {
	const direct = 'src/app/features/a/pages/direct.ts';
	const nested = 'src/app/features/a/pages/x/x.ts';
	const rootPage = 'src/app/pages/root.ts';
	const sibling = 'src/app/features/a/pages-other/x/x.ts';
	const outside = 'src/other/pages/x/x.ts';
	let projectDir: string;

	beforeAll(async () => {
		projectDir = await mkdtemp(path.join(tmpdir(), 'archunit-globstar-'));
		await writeFile(
			path.join(projectDir, 'tsconfig.json'),
			JSON.stringify({ include: ['src/**/*.ts'] })
		);
		for (const file of [
			direct,
			nested,
			rootPage,
			sibling,
			'src/other/pages/x/x.ts',
		]) {
			const destination = path.join(projectDir, file);
			await mkdir(path.dirname(destination), { recursive: true });
			await writeFile(destination, 'export {};\n');
		}
	});

	afterAll(async () => {
		await rm(projectDir, { recursive: true, force: true });
	});

	it.each([
		['src/app/**/pages/**', [direct, nested, rootPage]],
		['src/app/**/{pages/**,nothing/**}', [direct, nested, rootPage]],
		['**/pages/**', [direct, nested, rootPage, outside]],
		['src/app/features/a/pages/**', [direct, nested]],
		[/^src\/app\/(?:.*\/)?pages(?:\/|$)/g, [direct, nested, rootPage]],
	])('selects only the matching folders with %s', async (pattern, expected) => {
		const violations = await projectFiles(path.join(projectDir, 'tsconfig.json'))
			.inFolder(pattern)
			.shouldNot()
			.haveName('*.ts')
			.check();

		expect(violations).toHaveLength(expected.length);
		expect(
			violations.map(
				(violation) => (violation as ViolatingNode).projectedNode.label
			)
		).toEqual(expect.arrayContaining(expected));
	});

	it('matches multiple globstars in file paths', async () => {
		const violations = await projectFiles(path.join(projectDir, 'tsconfig.json'))
			.inPath('src/app/**/pages/**/x.ts')
			.shouldNot()
			.haveName('*.ts')
			.check();

		expect(violations).toMatchObject([{ projectedNode: { label: nested } }]);
	});

	it('applies compound globstars in folder exclusions', async () => {
		const violations = await projectFiles(path.join(projectDir, 'tsconfig.json'))
			.inFolder('src/app/**', { except: { inFolder: 'src/app/**/pages/**' } })
			.shouldNot()
			.haveName('*.ts')
			.check();

		expect(violations).toMatchObject([{ projectedNode: { label: sibling } }]);
	});
});
