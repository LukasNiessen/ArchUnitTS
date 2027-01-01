import { builtinModules } from 'module';
import ts from 'typescript';
import { Edge } from './graph';
import { ModuleReference } from './module-references';
import { ImportKind } from '../util/import-kinds';

/**
 * A place where a project file uses a module from outside the project by name: an npm
 * package such as `kysely`, a workspace package such as `@acme/db-client`, or a Node.js
 * built-in such as `node:fs`.
 */
export type ExternalModuleReference = {
	/** The file that uses the module, relative to the project root like graph labels */
	source: string;
	/**
	 * The module: the package name (`kysely`, `@nestjs/core`, also for `lodash/fp`),
	 * or `node:` and the name of a built-in (`node:fs`, also for `fs`)
	 */
	module: string;
	/** Whether the module is a Node.js built-in */
	builtin: boolean;
	/** The module specifier exactly as written, e.g. `'fs/promises'` */
	specifier: string;
	importKinds: ImportKind[];
	/**
	 * Whether the reference uses types only, so it is gone at run time: `import type`,
	 * `export type`, `import('x').T`, and `import { type A } from 'x'` unless the
	 * compiler options keep that one
	 */
	typeOnly: boolean;
	/** 1-based line of the reference */
	line: number;
	/** 1-based column of the reference */
	column: number;
};

/** The external modules used by the files of one graph, and where the files are. */
export type ExternalModules = {
	/** The absolute folder that the `source` paths are relative to */
	root: string;
	references: ExternalModuleReference[];
};

const externalModulesOfGraphs = new WeakMap<Edge[], ExternalModules>();

/**
 * Keeps the external modules found while a graph was extracted next to it, without
 * adding them to the graph: the graph has edges between files only.
 * @internal
 */
export const recordExternalModules = (graph: Edge[], modules: ExternalModules): void => {
	externalModulesOfGraphs.set(graph, modules);
};

/**
 * The external modules that the project files of a graph use. Empty for graphs that
 * were not extracted from a TypeScript project, such as Nx project graphs.
 */
export const externalModulesOf = (graph: Edge[]): ExternalModules =>
	externalModulesOfGraphs.get(graph) ?? { root: '', references: [] };

/** The built-ins that can be imported without `node:`, such as `fs` and `fs/promises`. */
const BARE_BUILTINS = new Set(builtinModules.filter((name) => !name.startsWith('node:')));

/** All built-ins without `node:`, also those only available with it, such as `test`. */
const BUILTINS = new Set(
	builtinModules.map((name) => (name.startsWith('node:') ? name.slice(5) : name))
);

/**
 * Whether a bare module specifier names a Node.js built-in, as Node.js resolves it: by
 * its exact name, such as `fs` and `fs/promises`. Not `test`, which is a built-in only as
 * `node:test`, and not `buffer/` or `process/browser`, which name the npm packages
 * `buffer` and `process`.
 */
export const isBuiltinModule = (specifier: string): boolean =>
	BARE_BUILTINS.has(specifier);

/**
 * npm package names: letters, digits and `-._~`, optionally under a scope, not
 * starting with `.`, `_` or `~`. Uppercase letters are allowed, as old packages have
 * them. So `~/x`, `@/x`, `$app/x` and `virtual:x`, which are path aliases or bundler
 * modules, are no package names.
 */
const PACKAGE_NAME = /^(@[a-z0-9-][a-z0-9-._~]*\/)?[a-z0-9-][a-z0-9-._~]*$/i;

/**
 * The npm package that a bare module specifier names, e.g. `lodash` for `lodash/fp`
 * and `@nestjs/core` for `@nestjs/core/injector`, or undefined if the specifier cannot
 * name a package.
 */
export const packageNameOf = (specifier: string): string | undefined => {
	const segments = specifier.split('/');
	const name = specifier.startsWith('@') ? segments.slice(0, 2).join('/') : segments[0];
	return PACKAGE_NAME.test(name) && (!name.startsWith('@') || segments.length > 1)
		? name
		: undefined;
};

/** Whether a module specifier is relative or absolute, or a package-internal `#` import. */
const isPathSpecifier = (specifier: string): boolean =>
	specifier.startsWith('.') ||
	specifier.startsWith('/') ||
	specifier.startsWith('#') ||
	/^[A-Za-z]:[\\/]/.test(specifier) ||
	specifier.startsWith('\\');

/** Whether a specifier matches one of the `paths` of a tsconfig, such as `@infra/*`. */
const matchesPathAlias = (
	specifier: string,
	compilerOptions: readonly ts.CompilerOptions[]
): boolean =>
	compilerOptions.some((options) =>
		Object.keys(options.paths ?? {}).some((alias) => {
			const star = alias.indexOf('*');
			if (star === -1) {
				return specifier === alias;
			}
			const prefix = alias.slice(0, star);
			const suffix = alias.slice(star + 1);
			return (
				specifier.length >= prefix.length + suffix.length &&
				specifier.startsWith(prefix) &&
				specifier.endsWith(suffix)
			);
		})
	);

/**
 * Finds out whether a module specifier names a module from outside the project, from
 * the way TypeScript resolved it:
 * - `node:` specifiers, and bare specifiers that are the exact name of a Node.js
 *   built-in (`fs`, `fs/promises`, not `buffer/`), are built-ins, as in Node.js;
 * - a bare specifier that TypeScript resolved through node_modules names a package,
 *   workspace packages included;
 * - a bare specifier that TypeScript resolved some other way (tsconfig `paths`,
 *   `baseUrl`) is a path alias into the project;
 * - an unresolved bare specifier names a package if it can be a package name and
 *   matches no tsconfig `paths` alias.
 * Relative and absolute specifiers name files of the project.
 *
 * @param resolutions how TypeScript resolved the specifier, empty if it could not
 * @returns the module and whether it is a built-in, or undefined
 * @internal
 */
export const classifyExternalModule = (
	specifier: string,
	resolutions: readonly { isExternalLibraryImport?: boolean }[],
	compilerOptions: readonly ts.CompilerOptions[]
): { module: string; builtin: boolean } | undefined => {
	if (specifier.length === 0 || isPathSpecifier(specifier)) {
		return undefined;
	}
	if (specifier.startsWith('node:')) {
		return { module: `node:${specifier.slice(5)}`, builtin: true };
	}
	if (isBuiltinModule(specifier)) {
		return { module: `node:${specifier}`, builtin: true };
	}
	if (resolutions.length > 0) {
		if (!resolutions.every((resolution) => resolution.isExternalLibraryImport)) {
			return undefined;
		}
	} else if (matchesPathAlias(specifier, compilerOptions)) {
		return undefined;
	}
	const name = packageNameOf(specifier);
	return name !== undefined ? { module: name, builtin: false } : undefined;
};

/**
 * The names a pattern of an external module rule is matched against: the module, the
 * specifier as written, and for built-ins the same without `node:`. So `'node:fs'`,
 * `'fs'` and `'node:*'` all match `import 'node:fs'` and `import 'fs/promises'`, and
 * `'lodash'` matches `import 'lodash/fp'`.
 */
export const namesOfExternalModule = (
	reference: Pick<ExternalModuleReference, 'module' | 'builtin' | 'specifier'>
): string[] => {
	const names = [reference.module, reference.specifier];
	if (reference.builtin) {
		const bare = reference.specifier.startsWith('node:')
			? reference.specifier.slice(5)
			: reference.specifier;
		names.push(
			bare,
			`node:${bare}`,
			bare.split('/')[0],
			`node:${bare.split('/')[0]}`
		);
	}
	return [...new Set(names)];
};

/**
 * Whether compiler options keep `import { type A } from 'x'` at run time, as
 * `import {} from 'x'` (`verbatimModuleSyntax`) or `import 'x'`
 * (`importsNotUsedAsValues`, before TypeScript 5.5).
 */
const keepsImportsOfTypes = (options: ts.CompilerOptions): boolean =>
	options.verbatimModuleSyntax === true ||
	options.importsNotUsedAsValues === ts.ImportsNotUsedAsValues.Preserve ||
	options.importsNotUsedAsValues === ts.ImportsNotUsedAsValues.Error;

/**
 * Whether a reference uses types only, so that TypeScript removes it: `import type`,
 * `export type` and `import('x').T` always, `import { type A } from 'x'` unless the
 * compiler options of the file keep it.
 * @internal
 */
export const isTypeOnlyReference = (
	reference: Pick<ModuleReference, 'importKinds' | 'typeOnlyNames'>,
	compilerOptions: readonly ts.CompilerOptions[]
): boolean =>
	(reference.importKinds.includes(ImportKind.TYPE) &&
		!reference.importKinds.includes(ImportKind.VALUE)) ||
	(reference.typeOnlyNames === true && !compilerOptions.some(keepsImportsOfTypes));

/** The names of all Node.js built-ins, with and without `node:`. */
export const builtinModuleNames = (): string[] => [
	...BUILTINS,
	...[...BUILTINS].map((name) => `node:${name}`),
];
