import fs from 'fs';
import os from 'os';
import path from 'path';
import { Checkable, describeRule, projectFiles, UserError } from '../..';
import { EmptyTestViolation } from '../../src/common/assertion';
import { ViolatingExternalModuleDependency } from '../../src/files/assertion';
import { ResultFactory, ViolationFactory } from '../../src/testing/common';

/**
 * A project that uses npm packages, a workspace package, Node.js built-ins and a path
 * alias. It is written to a temporary folder: node_modules cannot be committed, and
 * the root tsconfig of this repository compiles everything in test/.
 */
const writeProject = (files: Record<string, string>): string => {
	// realpath: TypeScript reports linked files by their real path, and on macOS the
	// temporary folder lies behind a link itself
	const root = fs.realpathSync(
		fs.mkdtempSync(path.join(os.tmpdir(), 'archunit-modules-'))
	);
	for (const [file, content] of Object.entries(files)) {
		fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
		fs.writeFileSync(path.join(root, file), content);
	}
	return root;
};

const tsconfig = (extra: object = {}): string =>
	JSON.stringify({
		compilerOptions: {
			target: 'es2022',
			module: 'commonjs',
			moduleResolution: 'node10',
			strict: true,
			noEmit: true,
			types: [],
			...extra,
		},
		include: ['src', 'packages/*/src'],
	});

const typedPackage = (name: string, types: string): Record<string, string> => ({
	[`node_modules/${name}/package.json`]: JSON.stringify({
		name,
		version: '1.0.0',
		types: 'index.d.ts',
	}),
	[`node_modules/${name}/index.d.ts`]: types,
});

const references = (violations: unknown[]): string[] =>
	violations.map((violation) => {
		if (violation instanceof EmptyTestViolation) {
			return `EMPTY ${violation.message}`;
		}
		const { reference } = violation as ViolatingExternalModuleDependency;
		return `${reference.source}:${reference.line} ${reference.module}`;
	});

describe('external modules', () => {
	let root: string;
	let project: string;

	beforeAll(() => {
		root = writeProject({
			'package.json': JSON.stringify({
				name: 'shop',
				version: '1.0.0',
				workspaces: ['packages/*'],
				dependencies: { kysely: '1.0.0', '@acme/db': '1.0.0' },
				devDependencies: { chai: '1.0.0', '@types/express': '1.0.0' },
			}),
			'tsconfig.json': tsconfig({ baseUrl: '.', paths: { '@app/*': ['src/*'] } }),
			...typedPackage('kysely', 'export declare class Kysely {}'),
			...typedPackage(
				'chai',
				'export interface Assertion { ok: boolean }\nexport declare const expect: (value: unknown) => Assertion;'
			),
			// installed only because another package needs it, never declared
			...typedPackage(
				'deep-eql',
				'declare const deepEql: (a: unknown, b: unknown) => boolean;\nexport default deepEql;'
			),
			'node_modules/express/package.json': JSON.stringify({
				name: 'express',
				main: 'index.js',
			}),
			'node_modules/express/index.js': 'module.exports = () => ({});',
			...typedPackage(
				'@types/express',
				'export interface Request { url: string }\ndeclare const express: () => unknown;\nexport default express;'
			),
			'packages/db/package.json': JSON.stringify({
				name: '@acme/db',
				main: 'src/index.ts',
			}),
			'packages/db/src/index.ts': 'export const db = 1;',
			'packages/db/src/self.ts':
				"import { db } from '@acme/db';\nexport const again = db;",
			// listed in the root package.json, not in the one of this package
			'packages/db/src/orm.ts':
				"import { Kysely } from 'kysely';\nexport const orm = Kysely;",
			'src/ui/orders.ts':
				"import { Kysely } from 'kysely';\nexport const orm = Kysely;",
			'src/domain/files.ts': [
				"import { readFileSync } from 'node:fs';",
				"import { join } from 'path';",
				'export const read = (file: string): string => String(readFileSync(join(file)));',
			].join('\n'),
			'src/domain/order.ts':
				"import { format } from '@app/shared/format';\nexport const label = format(1);",
			'src/shared/format.ts':
				'export const format = (n: number): string => n.toFixed(2);',
			'src/service/assert.ts':
				"import { expect } from 'chai';\nexport const check = (v: unknown) => expect(v);",
			'src/service/types.ts':
				"import type { Assertion } from 'chai';\nexport type A = Assertion;",
			'src/service/equal.ts':
				"import deepEql from 'deep-eql';\nexport const same = deepEql;",
			'src/service/request.ts':
				"import type { Request } from 'express';\nexport type R = Request;",
			'src/service/server.ts':
				"import express from 'express';\nexport const app = express;",
			'src/service/db.ts':
				"import { db } from '@acme/db';\nexport const database = db;",
			'src/service/fp.ts':
				"const fp = require('lodash/fp');\nexport const id = fp;",
			'src/service/pwa.ts':
				"import 'virtual:pwa-register';\nexport const pwa = true;",
			// every name a type: TypeScript drops these statements
			'src/typing/inline.ts':
				"import { type Assertion } from 'chai';\nexport type I = Assertion;",
			'src/typing/forward.ts': "export { type Assertion } from 'chai';",
			'src/service/check.mock.ts':
				"import { expect } from 'chai';\nexport const mock = expect;",
			// configures the module type of the files below it, declares nothing
			'src/esm/package.json': JSON.stringify({ type: 'module' }),
			'src/esm/util.ts':
				"import { Kysely } from 'kysely';\nexport const k = Kysely;",
		});
		fs.mkdirSync(path.join(root, 'node_modules', '@acme'), { recursive: true });
		fs.symlinkSync(
			path.join('..', '..', 'packages', 'db'),
			path.join(root, 'node_modules', '@acme', 'db'),
			'dir'
		);
		project = path.join(root, 'tsconfig.json');
	});

	afterAll(() => {
		fs.rmSync(root, { recursive: true, force: true });
	});

	describe('matching', () => {
		it('forbids a package', async () => {
			const violations = await projectFiles(project)
				.inFolder('src/ui/**')
				.shouldNot()
				.dependOnExternalModules()
				.matching('kysely')
				.check();

			expect(references(violations)).toEqual(['src/ui/orders.ts:1 kysely']);
		});

		it('forbids Node.js built-ins, written with or without node:', async () => {
			const all = await projectFiles(project)
				.inFolder('src/domain/**')
				.shouldNot()
				.dependOnExternalModules()
				.matching('node:*')
				.check();
			const fs = await projectFiles(project)
				.inFolder('src/domain/**')
				.shouldNot()
				.dependOnExternalModules()
				.matching('fs')
				.check();

			expect(references(all)).toEqual([
				'src/domain/files.ts:1 node:fs',
				'src/domain/files.ts:2 node:path',
			]);
			expect(references(fs)).toEqual(['src/domain/files.ts:1 node:fs']);
		});

		it('sees a workspace package used by its name, but not a path alias', async () => {
			const workspace = await projectFiles(project)
				.inFolder('src/service/**')
				.shouldNot()
				.dependOnExternalModules()
				.matching('@acme/*')
				.check();
			const alias = await projectFiles(project)
				.inFolder('src/domain/**')
				.shouldNot()
				.dependOnExternalModules()
				.matching('@app/*')
				.check();

			expect(references(workspace)).toEqual(['src/service/db.ts:1 @acme/db']);
			expect(alias).toEqual([]);
		});

		it('matches a package by name for an import of one of its files', async () => {
			const violations = await projectFiles(project)
				.inFolder('src/service/**')
				.shouldNot()
				.dependOnExternalModules()
				.matching('lodash')
				.check();

			expect(references(violations)).toEqual(['src/service/fp.ts:1 lodash']);
		});

		it('combines several patterns with or, in one call or chained', async () => {
			const service = () =>
				projectFiles(project)
					.inFolder('src/service/**', { except: { withName: '*.mock.ts' } })
					.shouldNot()
					.dependOnExternalModules();
			const expected = [
				'src/service/assert.ts:1 chai',
				'src/service/request.ts:1 express',
				'src/service/server.ts:1 express',
				'src/service/types.ts:1 chai',
			];

			const oneCall = await service().matching('chai', 'express').check();
			const chained = await service().matching('chai').matching('express').check();

			expect(references(oneCall).sort()).toEqual(expected);
			expect(references(chained).sort()).toEqual(expected);
		});

		it('with should(), allows only the matching modules', async () => {
			const violations = await projectFiles(project)
				.inFolder('src/domain/**')
				.should()
				.onlyDependOnExternalModules()
				.matching('node:fs')
				.check();

			expect(references(violations)).toEqual(['src/domain/files.ts:2 node:path']);
		});

		it('passes for a forbidden package that no file uses yet', async () => {
			const violations = await projectFiles(project)
				.inFolder('src/**')
				.shouldNot()
				.dependOnExternalModules()
				.matching('moment')
				.check();

			expect(violations).toEqual([]);
		});

		it('with should(), passes for an allowed module that no file uses, and reports the import that a typo leaves out', async () => {
			const unused = await projectFiles(project)
				.inFolder('src/domain/**')
				.should()
				.onlyDependOnExternalModules()
				.matching('node:fs', 'node:path', 'zod')
				.check();
			const typo = await projectFiles(project)
				.inFolder('src/domain/**')
				.should()
				.onlyDependOnExternalModules()
				.matching('node:fs', 'node:pth')
				.check();

			expect(unused).toEqual([]);
			expect(references(typo)).toEqual(['src/domain/files.ts:2 node:path']);
		});

		it('fails as an empty test when no file is selected', async () => {
			const violations = await projectFiles(project)
				.inFolder('src/uii/**')
				.shouldNot()
				.dependOnExternalModules()
				.matching('kysely')
				.check();

			expect(references(violations)).toEqual([
				"EMPTY No file matches 'src/uii/**' (the files this rule checks), so this rule checks nothing",
			]);
		});

		it('allowEmptyTests turns the empty test off', async () => {
			const violations = await projectFiles(project)
				.inFolder('src/uii/**')
				.shouldNot()
				.dependOnExternalModules()
				.matching('kysely')
				.check({ allowEmptyTests: true });

			expect(violations).toEqual([]);
		});

		it('needs at least one pattern', () => {
			expect(() =>
				projectFiles(project)
					.inFolder('src/ui/**')
					.shouldNot()
					.dependOnExternalModules()
					.matching()
			).toThrow('matching() needs at least one pattern');
		});

		it.each(['./packages/db/**', '/src/db.ts', '#internal/*'])(
			'rejects the path %s, which no external module can match',
			(pattern) => {
				expect(() =>
					projectFiles(project)
						.inFolder('src/ui/**')
						.shouldNot()
						.dependOnExternalModules()
						.matching('kysely', pattern)
				).toThrow(`matching('${pattern}') names a path`);
				expect(() =>
					projectFiles(project)
						.inFolder('src/ui/**')
						.should()
						.onlyDependOnExternalModules()
						.matching('kysely')
						.matching(pattern)
				).toThrow(UserError);
			}
		);
	});

	describe('package.json', () => {
		it('forbids devDependencies in production code, except type-only imports', async () => {
			const violations = await projectFiles(project)
				.inFolder('src/**', { except: { withName: '*.mock.ts' } })
				.shouldNot()
				.dependOnExternalModules()
				.thatAreDevDependencies()
				.check();

			expect(references(violations)).toEqual(['src/service/assert.ts:1 chai']);
			expect((violations[0] as ViolatingExternalModuleDependency).packageJson).toBe(
				'package.json'
			);
		});

		it('counts an import of types only when verbatimModuleSyntax keeps it', async () => {
			// verbatimModuleSyntax turns `import { type A } from 'chai'` into
			// `import {} from 'chai'`, which loads chai at run time
			const verbatim = writeProject({
				'package.json': JSON.stringify({
					name: 'lib',
					devDependencies: { chai: '1.0.0' },
				}),
				'tsconfig.json': tsconfig({
					module: 'esnext',
					moduleResolution: 'bundler',
					verbatimModuleSyntax: true,
				}),
				...typedPackage('chai', 'export interface Assertion { ok: boolean }'),
				'src/inline.ts':
					"import { type Assertion } from 'chai';\nexport type I = Assertion;",
				'src/types.ts':
					"import type { Assertion } from 'chai';\nexport type T = Assertion;",
			});
			try {
				const violations = await projectFiles(
					path.join(verbatim, 'tsconfig.json')
				)
					.inFolder('src/**')
					.shouldNot()
					.dependOnExternalModules()
					.thatAreDevDependencies()
					.check();

				expect(references(violations)).toEqual(['src/inline.ts:1 chai']);
			} finally {
				fs.rmSync(verbatim, { recursive: true, force: true });
			}
		});

		it('forbids packages that package.json does not list', async () => {
			// express is used at run time, but only its types are declared; a type-only
			// import of it is fine. The package.json in src/esm declares nothing, so the
			// root one applies there.
			const violations = await projectFiles(project)
				.inFolder('src/**')
				.shouldNot()
				.dependOnExternalModules()
				.thatAreUndeclared()
				.check();

			expect(references(violations).sort()).toEqual([
				'src/service/equal.ts:1 deep-eql',
				'src/service/fp.ts:1 lodash',
				'src/service/server.ts:1 express',
			]);
		});

		it('checks each file against the package.json closest to it, which may name the package itself', async () => {
			const violations = await projectFiles(project)
				.inFolder('packages/**')
				.shouldNot()
				.dependOnExternalModules()
				.thatAreUndeclared()
				.check();

			// self.ts imports its own package; the root package.json lists kysely
			expect(references(violations)).toEqual(['packages/db/src/orm.ts:1 kysely']);
			expect((violations[0] as ViolatingExternalModuleDependency).packageJson).toBe(
				'packages/db/package.json'
			);
		});

		it('fails as an empty test when no selected file has a package.json', async () => {
			const bare = writeProject({
				'tsconfig.json': tsconfig(),
				'src/a.ts': "import { x } from 'left-pad';\nexport const a = x;",
			});
			try {
				const violations = await projectFiles(path.join(bare, 'tsconfig.json'))
					.inFolder('src/**')
					.shouldNot()
					.dependOnExternalModules()
					.thatAreUndeclared()
					.check();

				expect(references(violations)).toEqual([
					"EMPTY No file with a package.json matches 'src/**' (the files this rule checks), so this rule checks nothing",
				]);
			} finally {
				fs.rmSync(bare, { recursive: true, force: true });
			}
		});

		it('fails with the path of a package.json that is not valid JSON', async () => {
			const broken = writeProject({
				'package.json': '{ "name": "broken", ',
				'tsconfig.json': tsconfig(),
				'src/a.ts': "import { x } from 'left-pad';\nexport const a = x;",
			});
			try {
				await expect(
					projectFiles(path.join(broken, 'tsconfig.json'))
						.inFolder('src/**')
						.shouldNot()
						.dependOnExternalModules()
						.thatAreUndeclared()
						.check()
				).rejects.toThrow(`Could not parse ${path.join(broken, 'package.json')}`);
			} finally {
				fs.rmSync(broken, { recursive: true, force: true });
			}
		});
	});

	describe('failure output', () => {
		const savedEnv = { ...process.env };

		beforeEach(() => {
			process.env.NO_COLOR = '1';
			delete process.env.FORCE_COLOR;
		});

		afterAll(() => {
			process.env = savedEnv;
		});

		const failureMessage = async (checkable: Checkable): Promise<string> => {
			const violations = await checkable.check();
			const rule = describeRule(checkable);
			return ResultFactory.result(
				false,
				violations.map((violation) =>
					ViolationFactory.from(violation, rule?.projectRoot)
				),
				rule
			).message();
		};

		/** Paths in messages: relative to the working directory inside it, else absolute. */
		const shown = (file: string): string => {
			const absolute = path.join(root, file);
			const relative = path.relative(process.cwd(), absolute);
			return relative.startsWith('..') || path.isAbsolute(relative)
				? absolute
				: relative.split(path.sep).join('/');
		};

		it('the module by name and the reference as written', async () => {
			const rule = projectFiles(project)
				.inFolder('src/domain/**')
				.shouldNot()
				.dependOnExternalModules()
				.matching('node:*')
				.because('the domain runs in the browser too');

			const message = await failureMessage(rule);

			expect(message).toContain(
				[
					"Rule:     files in folder 'src/domain/**' should not depend on external modules matching 'node:*'",
					'Because:  the domain runs in the browser too',
				].join('\n')
			);
			expect(message).toContain(
				[
					`1. ${shown('src/domain/files.ts')}:1:1 → node:fs   import 'node:fs'`,
					`2. ${shown('src/domain/files.ts')}:2:1 → node:path   import 'path'`,
				].join('\n')
			);
		});

		it('the package.json rules name the package.json and why, the allowlist says the module is not in it', async () => {
			const dev = projectFiles(project)
				.inFolder('src/service/**', { except: { withName: '*.mock.ts' } })
				.shouldNot()
				.dependOnExternalModules()
				.thatAreDevDependencies();
			const undeclared = projectFiles(project)
				.inFolder('src/service/**')
				.shouldNot()
				.dependOnExternalModules()
				.thatAreUndeclared();
			const inPackage = projectFiles(project)
				.inFolder('packages/**')
				.shouldNot()
				.dependOnExternalModules()
				.thatAreUndeclared();
			const allowlist = projectFiles(project)
				.inFolder('src/domain/**')
				.should()
				.onlyDependOnExternalModules()
				.matching('node:fs');

			expect(await failureMessage(dev)).toContain(
				[
					"Rule:     files in folder 'src/service/**' except '*.mock.ts' should not depend on packages that their package.json lists only as devDependencies",
				].join('\n')
			);
			expect(await failureMessage(dev)).toContain(
				`1. ${shown('src/service/assert.ts')}:1:1 → chai   import 'chai'   only a devDependency in ${shown('package.json')}`
			);
			expect(await failureMessage(undeclared)).toContain(
				"Rule:     files in folder 'src/service/**' should not depend on packages that their package.json does not list"
			);
			expect(await failureMessage(undeclared)).toContain(
				`${shown('src/service/fp.ts')}:1:12 → lodash   require('lodash/fp')   not listed in ${shown('package.json')}`
			);
			expect(await failureMessage(inPackage)).toContain(
				`1. ${shown('packages/db/src/orm.ts')}:1:1 → kysely   import 'kysely'   not listed in ${shown('packages/db/package.json')}`
			);
			expect(await failureMessage(allowlist)).toContain(
				"Rule:     files in folder 'src/domain/**' should only depend on external modules matching 'node:fs'"
			);
			expect(await failureMessage(allowlist)).toContain(
				`1. ${shown('src/domain/files.ts')}:2:1 → node:path   import 'path'   not in the allowed list`
			);
		});
	});
});
