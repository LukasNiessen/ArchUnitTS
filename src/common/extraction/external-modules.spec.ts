import ts from 'typescript';
import {
	classifyExternalModule,
	isBuiltinModule,
	isTypeOnlyReference,
	namesOfExternalModule,
	packageNameOf,
} from './external-modules';
import { ImportKind } from '../util/import-kinds';
import { typesPackageOf } from './package-manifests';

const throughNodeModules = [{ isExternalLibraryImport: true }];
const intoTheProject = [{ isExternalLibraryImport: false }];
const unresolved: { isExternalLibraryImport?: boolean }[] = [];

describe('external modules', () => {
	describe('classifyExternalModule', () => {
		it('leaves out relative, absolute and package-internal specifiers', () => {
			for (const specifier of ['./a', '../b', '/abs/c', '#internal', 'C:/x', '']) {
				expect(classifyExternalModule(specifier, unresolved, [])).toBeUndefined();
			}
		});

		it('names built-ins with node:, written either way, as Node.js resolves them', () => {
			expect(classifyExternalModule('node:fs', unresolved, [])).toEqual({
				module: 'node:fs',
				builtin: true,
			});
			expect(classifyExternalModule('fs/promises', throughNodeModules, [])).toEqual(
				{
					module: 'node:fs/promises',
					builtin: true,
				}
			);
			expect(classifyExternalModule('node:test', unresolved, [])).toEqual({
				module: 'node:test',
				builtin: true,
			});
			// `test` is a built-in only as `node:test`; without it, it is an npm package
			expect(classifyExternalModule('test', unresolved, [])).toEqual({
				module: 'test',
				builtin: false,
			});
		});

		it('takes only the exact names of built-ins: buffer/ and process/browser are npm packages', () => {
			expect(isBuiltinModule('fs')).toBe(true);
			expect(isBuiltinModule('fs/promises')).toBe(true);
			expect(isBuiltinModule('buffer/')).toBe(false);
			expect(isBuiltinModule('process/browser')).toBe(false);

			expect(classifyExternalModule('node:fs', unresolved, [])).toEqual({
				module: 'node:fs',
				builtin: true,
			});
			expect(classifyExternalModule('fs/promises', throughNodeModules, [])).toEqual(
				{ module: 'node:fs/promises', builtin: true }
			);
			// The buffer package tells browser code to import it as 'buffer/', so that
			// Node.js does not load the built-in instead
			expect(classifyExternalModule('buffer/', throughNodeModules, [])).toEqual({
				module: 'buffer',
				builtin: false,
			});
			expect(
				classifyExternalModule('process/browser', throughNodeModules, [])
			).toEqual({ module: 'process', builtin: false });
		});

		it('names the package of a specifier that TypeScript found in node_modules', () => {
			expect(classifyExternalModule('kysely', throughNodeModules, [])).toEqual({
				module: 'kysely',
				builtin: false,
			});
			expect(
				classifyExternalModule('@nestjs/core/injector', throughNodeModules, [])
			).toEqual({ module: '@nestjs/core', builtin: false });
		});

		it('leaves out specifiers that TypeScript resolved into the project, such as path aliases', () => {
			expect(
				classifyExternalModule('@app/shared', intoTheProject, [])
			).toBeUndefined();
			expect(
				classifyExternalModule('src/util', intoTheProject, [])
			).toBeUndefined();
		});

		it('names the package of an unresolved specifier, unless it matches a tsconfig path alias', () => {
			const paths = [{ paths: { '@app/*': ['src/*'], config: ['src/config.ts'] } }];

			expect(classifyExternalModule('lodash/fp', unresolved, paths)).toEqual({
				module: 'lodash',
				builtin: false,
			});
			expect(
				classifyExternalModule('@app/missing', unresolved, paths)
			).toBeUndefined();
			expect(classifyExternalModule('config', unresolved, paths)).toBeUndefined();
		});

		it('leaves out specifiers that cannot name a package', () => {
			for (const specifier of [
				'~/utils',
				'@/components',
				'$app/stores',
				'virtual:pwa',
			]) {
				expect(classifyExternalModule(specifier, unresolved, [])).toBeUndefined();
			}
		});
	});

	it('packageNameOf: the package of a specifier', () => {
		expect(packageNameOf('react')).toBe('react');
		expect(packageNameOf('react-dom/client')).toBe('react-dom');
		expect(packageNameOf('@scope/pkg/deep/file')).toBe('@scope/pkg');
		expect(packageNameOf('@scope')).toBeUndefined();
		expect(packageNameOf('JSONStream')).toBe('JSONStream');
	});

	it('namesOfExternalModule: what patterns are matched against', () => {
		expect(
			namesOfExternalModule({
				module: 'lodash',
				builtin: false,
				specifier: 'lodash/fp',
			})
		).toEqual(['lodash', 'lodash/fp']);
		expect(
			namesOfExternalModule({
				module: 'node:fs/promises',
				builtin: true,
				specifier: 'fs/promises',
			}).sort()
		).toEqual(['fs', 'fs/promises', 'node:fs', 'node:fs/promises']);
	});

	it('isTypeOnlyReference: whether TypeScript removes the reference', () => {
		const importType = { importKinds: [ImportKind.TYPE, ImportKind.NAMED] };
		const typeNames = {
			importKinds: [ImportKind.VALUE, ImportKind.NAMED],
			typeOnlyNames: true as const,
		};
		const value = { importKinds: [ImportKind.VALUE, ImportKind.NAMED] };
		const verbatim = [{ verbatimModuleSyntax: true }];
		const preserve = [{ importsNotUsedAsValues: ts.ImportsNotUsedAsValues.Preserve }];

		expect(isTypeOnlyReference(importType, [])).toBe(true);
		expect(isTypeOnlyReference(importType, verbatim)).toBe(true);
		expect(isTypeOnlyReference(typeNames, [])).toBe(true);
		expect(isTypeOnlyReference(typeNames, verbatim)).toBe(false);
		expect(isTypeOnlyReference(typeNames, preserve)).toBe(false);
		expect(isTypeOnlyReference(value, [])).toBe(false);
	});

	it('typesPackageOf: the @types package of a package', () => {
		expect(typesPackageOf('express')).toBe('@types/express');
		expect(typesPackageOf('@babel/core')).toBe('@types/babel__core');
	});
});
