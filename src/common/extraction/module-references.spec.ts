import ts from 'typescript';
import { collectModuleReferences } from './module-references';
import { ImportKind } from '../util/import-kinds';

const parse = (code: string): ts.SourceFile =>
	ts.createSourceFile('test.ts', code, ts.ScriptTarget.Latest, true);

const collect = (code: string, complete = true) =>
	collectModuleReferences(parse(code), { complete });

describe('collectModuleReferences', () => {
	it('collects static imports with their position', () => {
		const references = collect(
			['const x = 1;', "import { query } from '../db/db';"].join('\n')
		);

		expect(references).toEqual([
			{
				specifier: '../db/db',
				importKinds: [ImportKind.VALUE, ImportKind.NAMED],
				line: 2,
				column: 1,
			},
		]);
	});

	it('collects side-effect imports', () => {
		expect(collect("import './polyfills';")).toEqual([
			{ specifier: './polyfills', importKinds: [], line: 1, column: 1 },
		]);
	});

	it('collects re-exports of barrel files', () => {
		const references = collect(
			[
				"export { query } from '../db/db';",
				"export * from '../db/other';",
				"export * as repo from '../db/repo';",
				"export type { Row } from '../db/types';",
			].join('\n')
		);

		expect(references.map((r) => [r.specifier, r.importKinds])).toEqual([
			['../db/db', [ImportKind.VALUE, ImportKind.RE_EXPORT, ImportKind.NAMED]],
			['../db/other', [ImportKind.VALUE, ImportKind.RE_EXPORT]],
			[
				'../db/repo',
				[ImportKind.VALUE, ImportKind.RE_EXPORT, ImportKind.NAMESPACE],
			],
			['../db/types', [ImportKind.TYPE, ImportKind.RE_EXPORT, ImportKind.NAMED]],
		]);
	});

	it('ignores local exports without a module specifier', () => {
		expect(collect('const a = 1;\nexport { a };')).toEqual([]);
	});

	it('collects import-equals declarations', () => {
		expect(collect("import db = require('../db/db');")).toEqual([
			{
				specifier: '../db/db',
				importKinds: [ImportKind.VALUE, ImportKind.REQUIRE],
				line: 1,
				column: 1,
			},
		]);
	});

	it('collects dynamic imports nested inside functions', () => {
		const references = collect(
			[
				'export const load = async () => {',
				"\tconst { a } = await import('../a/a');",
				'\treturn a;',
				'};',
			].join('\n')
		);

		expect(references).toEqual([
			{
				specifier: '../a/a',
				importKinds: [ImportKind.VALUE, ImportKind.DYNAMIC],
				line: 2,
				column: 22,
			},
		]);
	});

	it('collects dynamic imports written as template literals without substitutions', () => {
		expect(collect('void import(`../a/a`);').map((r) => r.specifier)).toEqual([
			'../a/a',
		]);
	});

	it('collects require calls anywhere in the file', () => {
		const references = collect(
			[
				"const top = require('../db/db');",
				'function later() {',
				"\treturn require('../db/later');",
				'}',
			].join('\n')
		);

		expect(references.map((r) => [r.specifier, r.importKinds, r.line])).toEqual([
			['../db/db', [ImportKind.VALUE, ImportKind.REQUIRE], 1],
			['../db/later', [ImportKind.VALUE, ImportKind.REQUIRE], 3],
		]);
	});

	it('collects inline type imports', () => {
		const references = collect("let row: import('../db/types').Row;");

		expect(references).toEqual([
			{
				specifier: '../db/types',
				importKinds: [ImportKind.TYPE],
				line: 1,
				column: 10,
			},
		]);
	});

	it('marks imports and re-exports whose names are all types', () => {
		const references = collect(
			[
				"import { type A, type B } from 'all-types';",
				"import { type A as C, d } from 'some-types';",
				"import E, { type F } from 'default-value';",
				"import {} from 'no-names';",
				"import type { G } from 'type-only';",
				"export { type H } from 'all-types-again';",
				"export { type I, j } from 'some-types-again';",
			].join('\n')
		);

		expect(references.map((r) => [r.specifier, r.typeOnlyNames ?? false])).toEqual([
			['all-types', true],
			['some-types', false],
			['default-value', false],
			['no-names', false],
			['type-only', false],
			['all-types-again', true],
			['some-types-again', false],
		]);
	});

	it('skips specifiers that are not string literals', () => {
		const references = collect(
			[
				"const name = '../db/db';",
				'void import(name);',
				'void require(name);',
				'void import(`../${name}`);',
			].join('\n')
		);

		expect(references).toEqual([]);
	});

	it('reads import declarations as earlier versions did, even malformed ones', () => {
		// `import x from y` does not compile, but earlier versions still resolved 'y'
		for (const complete of [false, true]) {
			expect(collect('import x from y;', complete).map((r) => r.specifier)).toEqual(
				['y']
			);
		}
	});

	it('does not treat other functions or methods as require', () => {
		const references = collect(
			["loader.require('../db/db');", "requireAll('../db/db');"].join('\n')
		);

		expect(references).toEqual([]);
	});

	it('returns references in source order', () => {
		const references = collect(
			[
				'async function f() {',
				"\treturn import('./late');",
				'}',
				"import { early } from './early';",
				"export * from './barrel';",
			].join('\n')
		);

		expect(references.map((r) => r.specifier)).toEqual([
			'./late',
			'./early',
			'./barrel',
		]);
	});

	it('handles very deeply nested code, such as generated or minified files', () => {
		const terms = Array.from({ length: 20000 }, (_, i) => `'${i}'`).join(' + ');
		const references = collect(`const s = ${terms};\nconst x = require('./x');`);

		expect(references).toEqual([
			{
				specifier: './x',
				importKinds: [ImportKind.VALUE, ImportKind.REQUIRE],
				line: 2,
				column: 11,
			},
		]);
	});

	it('only collects top-level import declarations when not complete', () => {
		const references = collect(
			[
				"import { a } from './a';",
				"export * from './barrel';",
				"import b = require('./b');",
				"const c = require('./c');",
				"void import('./d');",
			].join('\n'),
			false
		);

		expect(references.map((r) => r.specifier)).toEqual(['./a']);
	});
});
