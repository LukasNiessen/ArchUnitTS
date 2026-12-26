import fs from 'fs';
import os from 'os';
import path from 'path';
import { extractGraph, projectFiles, projectSlices } from '../..';
import { ViolatingCycle } from '../../src/files/assertion';
import { ViolatingEdge } from '../../src/slices/assertion';

/**
 * An npm workspace whose packages import each other by package name. npm, pnpm and
 * yarn link workspace packages into node_modules, so TypeScript finds them there.
 * Their files still belong to the project: dependencies between them are internal.
 *
 * The workspace is written to a temporary folder, because the package links cannot
 * be committed and the root tsconfig of this repository compiles everything in test/.
 */
describe('workspace packages', () => {
	let root: string;
	let tsConfig: string;

	beforeAll(() => {
		// realpath: TypeScript reports the files it finds through a link by their real
		// path, and on macOS the temporary folder lies behind a link itself
		root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'archunit-ws-')));
		const files: Record<string, string> = {
			'package.json': JSON.stringify({ private: true, workspaces: ['packages/*'] }),
			'tsconfig.json': JSON.stringify({
				compilerOptions: {
					target: 'es2022',
					module: 'commonjs',
					moduleResolution: 'node10',
					strict: true,
					noEmit: true,
					types: [],
				},
				include: ['packages/*/src'],
			}),
			'packages/core/package.json': JSON.stringify({
				name: '@ws/core',
				main: 'src/index.ts',
				dependencies: { '@ws/app': '1.0.0' },
			}),
			'packages/core/src/index.ts': [
				"import { appVersion } from '@ws/app';",
				"export { pub } from './pub';",
				'export const coreUsesApp = appVersion;',
			].join('\n'),
			'packages/core/src/pub.ts': 'export const pub = 1;',
			'packages/core/src/internal/secret.ts': 'export const secret = 42;',
			'packages/app/package.json': JSON.stringify({
				name: '@ws/app',
				main: 'src/index.ts',
				dependencies: { '@ws/core': '1.0.0' },
			}),
			'packages/app/src/index.ts': [
				"import { pub } from '@ws/core';",
				"import { secret } from '@ws/core/src/internal/secret';",
				'export const appVersion = 1;',
				'export const used = pub + secret;',
			].join('\n'),
		};
		for (const [file, content] of Object.entries(files)) {
			fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
			fs.writeFileSync(path.join(root, file), content);
		}
		fs.mkdirSync(path.join(root, 'node_modules', '@ws'), { recursive: true });
		for (const name of ['core', 'app']) {
			fs.symlinkSync(
				path.join('..', '..', 'packages', name),
				path.join(root, 'node_modules', '@ws', name),
				'dir'
			);
		}
		tsConfig = path.join(root, 'tsconfig.json');
	});

	afterAll(() => {
		fs.rmSync(root, { recursive: true, force: true });
	});

	it('dependencies between them are internal, under their real path', async () => {
		const graph = await extractGraph(tsConfig);

		expect(
			graph
				.filter((edge) => edge.source !== edge.target)
				.map(({ source, target, external }) => ({ source, target, external }))
				.sort((a, b) => a.source.localeCompare(b.source))
		).toEqual([
			{
				source: 'packages/app/src/index.ts',
				target: 'packages/core/src/index.ts',
				external: false,
			},
			{
				source: 'packages/app/src/index.ts',
				target: 'packages/core/src/internal/secret.ts',
				external: false,
			},
			{
				source: 'packages/core/src/index.ts',
				target: 'packages/app/src/index.ts',
				external: false,
			},
			{
				source: 'packages/core/src/index.ts',
				target: 'packages/core/src/pub.ts',
				external: false,
			},
		]);
	});

	it('a cycle between two packages is found', async () => {
		const violations = await projectFiles(tsConfig)
			.inFolder('packages/**')
			.should()
			.haveNoCycles()
			.check();

		expect(violations).toHaveLength(1);
		expect(
			(violations[0] as ViolatingCycle).cycle
				.map((edge) => `${edge.sourceLabel} -> ${edge.targetLabel}`)
				.sort()
		).toEqual([
			'packages/app/src/index.ts -> packages/core/src/index.ts',
			'packages/core/src/index.ts -> packages/app/src/index.ts',
		]);
	});

	it('a slice per package sees the dependency of one package on another', async () => {
		const violations = await projectSlices(tsConfig)
			.definedBy('packages/(**)/')
			.shouldNot()
			.containDependency('core', 'app')
			.check();

		expect(violations).toHaveLength(1);
		expect((violations[0] as ViolatingEdge).projectedEdge).toMatchObject({
			sourceLabel: 'core',
			targetLabel: 'app',
			cumulatedEdges: [
				expect.objectContaining({
					source: 'packages/core/src/index.ts',
					target: 'packages/app/src/index.ts',
					specifier: '@ws/app',
					line: 1,
				}),
			],
		});
	});

	it('a file rule still sees a deep import into another package', async () => {
		const violations = await projectFiles(tsConfig)
			.inFolder('packages/app/**')
			.shouldNot()
			.dependOnFiles()
			.inFolder('packages/core/src/internal/**')
			.check();

		expect(violations).toHaveLength(1);
	});
});
