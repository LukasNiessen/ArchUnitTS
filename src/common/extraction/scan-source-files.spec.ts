import fs from 'fs';
import os from 'os';
import path from 'path';
import ts from 'typescript';
import { collectModuleReferences, ModuleReference } from './module-references';
import { scanSourceFiles } from './scan-source-files';

/**
 * A project with the kinds of files a program can contain: files outside `include`
 * reached by an import or a triple-slash reference, JavaScript, JSON, an ambient module,
 * automatic @types, packages with their own imports, and two copies of the same package
 * version, which TypeScript turns into a redirect.
 */
const projectFiles: Record<string, string> = {
	'tsconfig.json': JSON.stringify({
		compilerOptions: {
			target: 'es2020',
			module: 'commonjs',
			moduleResolution: 'node',
			allowJs: true,
			resolveJsonModule: true,
			esModuleInterop: true,
			types: ['shared'],
			noEmit: true,
		},
		include: ['src'],
	}),
	'src/index.ts': [
		'/// <reference path="../outside/ref.ts" />',
		"import { a } from './a';",
		"import type { T } from './types';",
		"import data from './data.json';",
		"import { A } from 'pkg-a';",
		"import { b } from 'pkg-b';",
		"import { C } from 'pkg-c';",
		"import 'ambient-mod';",
		"import legacy = require('./legacy');",
		"export * from './barrel';",
		"export const lazy = () => import('./lazy');",
		"export type Lazy = import('./types').T;",
		'export const all = [a, data, b, legacy] as unknown as [T, A, C];',
	].join('\n'),
	'src/a.ts': "import { out } from '../outside/out';\nexport const a = out;",
	'src/types.ts': 'export type T = { t: number };',
	'src/barrel.ts': "export { a } from './a';",
	'src/lazy.ts': 'export default 1;',
	'src/legacy.js': "const { a } = require('./a');\nmodule.exports = a;",
	'src/data.json': '{ "x": 1 }',
	'src/ambient.d.ts': "declare module 'ambient-mod' { export const m: number; }",
	'outside/ref.ts': 'declare const ref: number;',
	'outside/out.ts': 'export const out = 1;',
	'node_modules/@types/shared/index.d.ts': 'declare const shared: number;',
	'node_modules/pkg-a/package.json': '{ "name": "pkg-a", "version": "1.0.0" }',
	'node_modules/pkg-a/index.d.ts': "import { I } from './inner';\nexport type A = I;",
	'node_modules/pkg-a/inner.d.ts': 'export type I = string;',
	'node_modules/pkg-b/package.json': '{ "name": "pkg-b", "version": "1.0.0" }',
	'node_modules/pkg-b/index.d.ts': "import { C } from 'pkg-c';\nexport const b: C;",
	// First copy of pkg-c@2.0.0 the program finds, through pkg-b.
	'node_modules/pkg-b/node_modules/pkg-c/package.json':
		'{ "name": "pkg-c", "version": "2.0.0" }',
	'node_modules/pkg-b/node_modules/pkg-c/index.d.ts':
		"import { S } from './second';\nexport type C = S;",
	'node_modules/pkg-b/node_modules/pkg-c/second.d.ts': 'export type S = 2;',
	// Second copy: the program redirects it to the first one and reads that one's tree.
	'node_modules/pkg-c/package.json': '{ "name": "pkg-c", "version": "2.0.0" }',
	'node_modules/pkg-c/index.d.ts': "import { F } from './first';\nexport type C = F;",
	'node_modules/pkg-c/first.d.ts': 'export type F = 1;',
};

describe('scanSourceFiles', () => {
	let root: string;
	let config: ts.ParsedCommandLine;

	beforeAll(() => {
		root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'archunit-scan-')));
		for (const [file, content] of Object.entries(projectFiles)) {
			fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
			fs.writeFileSync(path.join(root, file), content);
		}
		const configFile = path.join(root, 'tsconfig.json');
		config = ts.parseJsonConfigFileContent(
			ts.readConfigFile(configFile, ts.sys.readFile).config,
			ts.sys,
			root,
			{},
			configFile
		);
	});

	afterAll(() => {
		fs.rmSync(root, { recursive: true, force: true });
	});

	/** What extraction did before: create the program, then read every file of it. */
	const readProgram = (
		referencesOf: (sourceFile: ts.SourceFile) => ModuleReference[]
	) =>
		ts
			.createProgram(
				config.fileNames,
				config.options,
				ts.createCompilerHost(config.options)
			)
			.getSourceFiles()
			.map((sourceFile) => ({
				fileName: sourceFile.fileName,
				references: referencesOf(sourceFile),
			}));

	const scan = (referencesOf: (sourceFile: ts.SourceFile) => ModuleReference[]) =>
		scanSourceFiles(
			config.fileNames,
			config.options,
			ts.createCompilerHost(config.options),
			referencesOf
		);

	it.each([
		['all references', () => true],
		['top-level imports', () => false],
		[
			'all references outside node_modules',
			(fileName: string) => !fileName.includes('node_modules'),
		],
	])('finds the files of the program with the same %s', (_, complete) => {
		const referencesOf = (sourceFile: ts.SourceFile) =>
			collectModuleReferences(sourceFile, {
				complete: complete(sourceFile.fileName),
			});

		const expected = readProgram(referencesOf);
		const scanned = scan(referencesOf);

		expect(scanned).toEqual(expected);
	});

	it('includes every kind of file of the test project', () => {
		const fileNames = scan(() => []).map((file) =>
			path.relative(root, file.fileName)
		);

		expect(fileNames).toEqual(
			expect.arrayContaining([
				'src/index.ts',
				'src/legacy.js',
				'src/data.json',
				'outside/ref.ts',
				'outside/out.ts',
				'node_modules/@types/shared/index.d.ts',
				'node_modules/pkg-a/inner.d.ts',
				'node_modules/pkg-b/node_modules/pkg-c/index.d.ts',
				'node_modules/pkg-c/index.d.ts',
			])
		);
	});

	it('reads a redirected package copy the way the program does', () => {
		const scanned = scan((sourceFile) =>
			collectModuleReferences(sourceFile, { complete: false })
		);
		const specifiersOf = (file: string) =>
			scanned
				.find((scannedFile) => scannedFile.fileName === path.join(root, file))
				?.references.map((reference) => reference.specifier);

		// The program uses the tree of the copy it found first for the second copy too.
		expect(specifiersOf('node_modules/pkg-c/index.d.ts')).toEqual(['./second']);
		expect(specifiersOf('node_modules/pkg-b/node_modules/pkg-c/index.d.ts')).toEqual([
			'./second',
		]);
	});

	it('releases the syntax trees of the project files', () => {
		const host = ts.createCompilerHost(config.options);
		const parsed: ts.SourceFile[] = [];
		const getSourceFile = host.getSourceFile;
		host.getSourceFile = (...args) => {
			const sourceFile = getSourceFile(...args);
			if (sourceFile) {
				parsed.push(sourceFile);
			}
			return sourceFile;
		};

		const scanned = scanSourceFiles(
			config.fileNames,
			config.options,
			host,
			(sourceFile) => collectModuleReferences(sourceFile, { complete: true })
		);

		const projectTrees = parsed.filter(
			(sourceFile) => !path.relative(root, sourceFile.fileName).startsWith('..')
		);
		const unreleased = projectTrees
			.filter((sourceFile) => sourceFile.statements.length > 0)
			.map((sourceFile) => path.relative(root, sourceFile.fileName));

		expect(projectTrees.length).toBeGreaterThan(10);
		// Only the redirected copy of pkg-c, which the program never reads, and the first
		// copy, parsed again afterwards to read the redirect.
		expect(unreleased).toEqual([
			'node_modules/pkg-c/index.d.ts',
			'node_modules/pkg-b/node_modules/pkg-c/index.d.ts',
		]);
		const index = scanned.find(
			(file) => file.fileName === path.join(root, 'src/index.ts')
		);
		expect(index?.references.map((reference) => reference.specifier)).toEqual([
			'./a',
			'./types',
			'./data.json',
			'pkg-a',
			'pkg-b',
			'pkg-c',
			'ambient-mod',
			'./legacy',
			'./barrel',
			'./lazy',
			'./types',
		]);
	});
});
