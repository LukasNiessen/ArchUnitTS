import ts from 'typescript';
import { collectModuleReferences } from '../../src/common/extraction/collect-module-references';

const referencesOf = (code: string) =>
	collectModuleReferences(
		ts.createSourceFile('file.ts', code, ts.ScriptTarget.Latest, true)
	);

describe('collectModuleReferences', () => {
	it('collects import declarations', () => {
		expect(referencesOf(`import { a } from './a';`)).toEqual([
			{ specifier: './a', importKinds: ['value', 'named'] },
		]);
	});

	it('collects side-effect imports without import kinds', () => {
		expect(referencesOf(`import './polyfills';`)).toEqual([
			{ specifier: './polyfills', importKinds: [] },
		]);
	});

	it.each([
		[`export * from './a';`, ['value', 're-export']],
		[`export * as ns from './a';`, ['value', 're-export', 'namespace']],
		[`export { a, b as c } from './a';`, ['value', 're-export', 'named']],
		[`export { default } from './a';`, ['value', 're-export', 'named']],
		[`export type { A } from './a';`, ['type', 're-export', 'named']],
	])('collects re-exports: %s', (code, importKinds) => {
		expect(referencesOf(code)).toEqual([{ specifier: './a', importKinds }]);
	});

	it('ignores local exports without a module specifier', () => {
		expect(referencesOf(`const a = 1; export { a }; export default a;`)).toEqual([]);
	});

	it('collects import-equals require declarations', () => {
		expect(
			referencesOf(`import a = require('./a'); import type B = require('./b');`)
		).toEqual([
			{ specifier: './a', importKinds: ['value', 'require'] },
			{ specifier: './b', importKinds: ['type', 'require'] },
		]);
	});

	it('ignores import-equals aliases of namespaces', () => {
		expect(
			referencesOf(`namespace N { export const x = 1; } import y = N.x;`)
		).toEqual([]);
	});

	it('collects dynamic imports anywhere in the file', () => {
		const code = `
			export async function load(flag: boolean) {
				if (flag) {
					return (await import('./lazy')).value;
				}
				return import(\`./template\`, { with: { type: 'json' } });
			}`;

		expect(referencesOf(code)).toEqual([
			{ specifier: './lazy', importKinds: ['value', 'dynamic'] },
			{ specifier: './template', importKinds: ['value', 'dynamic'] },
		]);
	});

	it('collects require calls anywhere in the file', () => {
		const code = `
			const top = require('./top');
			function nested() {
				return () => require('./nested').value;
			}`;

		expect(referencesOf(code)).toEqual([
			{ specifier: './top', importKinds: ['value', 'require'] },
			{ specifier: './nested', importKinds: ['value', 'require'] },
		]);
	});

	it('collects import type references', () => {
		const code = `
			type A = import('./a').A;
			let b: typeof import('./b');`;

		expect(referencesOf(code)).toEqual([
			{ specifier: './a', importKinds: ['type'] },
			{ specifier: './b', importKinds: ['type'] },
		]);
	});

	it('collects imports nested in ambient module declarations', () => {
		const code = `
			declare module 'plugin' {
				import { Base } from 'base';
				export { Extra } from 'extra';
			}`;

		expect(referencesOf(code)).toEqual([
			{ specifier: 'base', importKinds: ['value', 'named'] },
			{ specifier: 'extra', importKinds: ['value', 're-export', 'named'] },
		]);
	});

	it('skips specifiers that cannot be resolved statically', () => {
		const code = `
			const name = './computed';
			import(name);
			require('./' + name);
			require(\`./\${name}\`);
			loader.require('./member');
			require('./a', './b');`;

		expect(referencesOf(code)).toEqual([]);
	});
});
