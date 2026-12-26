import ts from 'typescript';
import { ImportKind } from '../util/import-kinds';
import {
	determineImportKinds,
	determineReExportKinds,
} from '../util/import-kinds-helper';

/**
 * One place in a source file that makes it depend on another module.
 */
export type ModuleReference = {
	/** The module specifier exactly as written, e.g. `'../db/db'` */
	specifier: string;
	importKinds: ImportKind[];
	/** 1-based line of the statement or call that references the module */
	line: number;
	/** 1-based column of the statement or call that references the module */
	column: number;
	/**
	 * Set for `import { type A } from './x'` and `export { type A } from './x'`: every
	 * name is a type, so TypeScript drops the statement, unless compiler options such as
	 * `verbatimModuleSyntax` keep it as `import {} from './x'`.
	 */
	typeOnlyNames?: true;
};

const literalText = (node: ts.Node | undefined): string | undefined => {
	if (node && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))) {
		return node.text;
	}
	return undefined;
};

/**
 * The specifier of an import declaration, read the way ArchUnitTS always has: the text
 * of whatever is written there. Valid code always has a string literal here; reading
 * malformed code (`import x from y`) the same way keeps the graph as it was.
 */
const importDeclarationSpecifier = (
	declaration: ts.ImportDeclaration
): string | undefined => (declaration.moduleSpecifier as { text?: string }).text;

/** Whether every name in `{ type A, type B }` is a type; false for `{}`. */
const onlyTypeNames = (
	names: ts.NamedImportBindings | ts.NamedExportBindings | undefined
): boolean =>
	names !== undefined &&
	(ts.isNamedImports(names) || ts.isNamedExports(names)) &&
	names.elements.length > 0 &&
	names.elements.every((element) => element.isTypeOnly);

const isRequireCall = (node: ts.CallExpression): boolean =>
	ts.isIdentifier(node.expression) &&
	node.expression.text === 'require' &&
	node.arguments.length === 1;

const isDynamicImport = (node: ts.CallExpression): boolean =>
	node.expression.kind === ts.SyntaxKind.ImportKeyword;

/**
 * Collects the modules a source file depends on.
 *
 * With `complete: false` only top-level `import ... from './x'` and `import './x'`
 * declarations are collected: the graph of ArchUnitTS 2.6 and earlier. This is used for
 * files outside the project, such as node_modules, which keeps extraction fast, and for
 * project files with the option `extendedDependencies: false`.
 *
 * With `complete: true` (project files, by default) every way of depending on a module
 * counts:
 * - `import ... from './x'` and `import './x'`
 * - re-exports: `export ... from './x'` (barrel files)
 * - `import x = require('./x')`
 * - dynamic imports anywhere in the file: `import('./x')`
 * - CommonJS calls anywhere in the file: `require('./x')`
 * - inline type imports: `import('./x').SomeType`
 *
 * Only string literal specifiers of these can be resolved; `import(variable)` is
 * skipped. The references are returned in source order.
 */
export const collectModuleReferences = (
	sourceFile: ts.SourceFile,
	options: { complete: boolean }
): ModuleReference[] => {
	const references: ModuleReference[] = [];

	const add = (
		node: ts.Node,
		specifier: string | undefined,
		importKinds: ImportKind[],
		typeOnlyNames = false
	): void => {
		if (specifier === undefined) {
			return;
		}
		const position = sourceFile.getLineAndCharacterOfPosition(
			node.getStart(sourceFile)
		);
		references.push({
			specifier,
			importKinds,
			line: position.line + 1,
			column: position.character + 1,
			...(typeOnlyNames ? { typeOnlyNames: true } : {}),
		});
	};

	ts.forEachChild(sourceFile, (statement) => {
		if (ts.isImportDeclaration(statement)) {
			const clause = statement.importClause;
			add(
				statement,
				importDeclarationSpecifier(statement),
				determineImportKinds(statement),
				clause !== undefined &&
					!clause.isTypeOnly &&
					clause.name === undefined &&
					onlyTypeNames(clause.namedBindings)
			);
		} else if (!options.complete) {
			return;
		} else if (ts.isExportDeclaration(statement) && statement.moduleSpecifier) {
			add(
				statement,
				literalText(statement.moduleSpecifier),
				determineReExportKinds(statement),
				!statement.isTypeOnly && onlyTypeNames(statement.exportClause)
			);
		} else if (
			ts.isImportEqualsDeclaration(statement) &&
			ts.isExternalModuleReference(statement.moduleReference)
		) {
			add(statement, literalText(statement.moduleReference.expression), [
				statement.isTypeOnly ? ImportKind.TYPE : ImportKind.VALUE,
				ImportKind.REQUIRE,
			]);
		}
	});

	if (options.complete) {
		// A stack instead of recursion: generated or minified code can nest thousands of
		// levels deep (think `'a' + 'b' + ...`), which would overflow the call stack.
		const pending: ts.Node[] = [sourceFile];
		for (let node = pending.pop(); node !== undefined; node = pending.pop()) {
			if (ts.isCallExpression(node)) {
				if (isDynamicImport(node)) {
					add(node, literalText(node.arguments[0]), [
						ImportKind.VALUE,
						ImportKind.DYNAMIC,
					]);
				} else if (isRequireCall(node)) {
					add(node, literalText(node.arguments[0]), [
						ImportKind.VALUE,
						ImportKind.REQUIRE,
					]);
				}
			} else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
				add(node, literalText(node.argument.literal), [ImportKind.TYPE]);
			}
			ts.forEachChild(node, (child) => {
				pending.push(child);
			});
		}
	}

	return references.sort((a, b) => a.line - b.line || a.column - b.column);
};
