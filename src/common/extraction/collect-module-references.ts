import ts from 'typescript';
import { ImportKind } from '../util/import-kinds';
import { determineImportKinds } from '../util/import-kinds-helper';

/**
 * A module specifier found in a source file, together with how it is used.
 */
export type ModuleReference = {
	specifier: string;
	importKinds: ImportKind[];
};

/**
 * Collects every statically known module reference of a source file.
 *
 * The whole syntax tree is visited, not just top-level statements, so a
 * dependency cannot hide inside a function body, a conditional branch or an
 * ambient module block. The following forms are collected:
 *
 *  | Syntax                                   | Import kinds                     |
 *  | ---------------------------------------- | -------------------------------- |
 *  | `import { a } from './x'`                | see {@link determineImportKinds} |
 *  | `export { a } from './x'`                | value, re-export, named          |
 *  | `export * from './x'`                    | value, re-export                 |
 *  | `export * as ns from './x'`              | value, re-export, namespace      |
 *  | `export type { A } from './x'`           | type, re-export, named           |
 *  | `import x = require('./x')`              | value, require                   |
 *  | `require('./x')`                         | value, require                   |
 *  | `import('./x')`                          | value, dynamic                   |
 *  | `type T = import('./x').A`               | type                             |
 *
 * Specifiers that are not string literals (for example `import(name)` or
 * `require(base + '/x')`) cannot be resolved statically and are skipped.
 */
export const collectModuleReferences = (sourceFile: ts.SourceFile): ModuleReference[] => {
	const references: ModuleReference[] = [];

	const add = (specifier: ts.Node | undefined, importKinds: ImportKind[]): void => {
		if (specifier && ts.isStringLiteralLike(specifier)) {
			references.push({ specifier: specifier.text, importKinds });
		}
	};

	const visit = (node: ts.Node): void => {
		if (ts.isImportDeclaration(node)) {
			add(node.moduleSpecifier, determineImportKinds(node));
		} else if (ts.isExportDeclaration(node)) {
			add(node.moduleSpecifier, determineReExportKinds(node));
		} else if (
			ts.isImportEqualsDeclaration(node) &&
			ts.isExternalModuleReference(node.moduleReference)
		) {
			add(node.moduleReference.expression, [
				node.isTypeOnly ? ImportKind.TYPE : ImportKind.VALUE,
				ImportKind.REQUIRE,
			]);
		} else if (ts.isImportTypeNode(node)) {
			if (ts.isLiteralTypeNode(node.argument)) {
				add(node.argument.literal, [ImportKind.TYPE]);
			}
		} else if (ts.isCallExpression(node) && node.arguments.length > 0) {
			if (node.expression.kind === ts.SyntaxKind.ImportKeyword) {
				add(node.arguments[0], [ImportKind.VALUE, ImportKind.DYNAMIC]);
			} else if (
				ts.isIdentifier(node.expression) &&
				node.expression.text === 'require' &&
				node.arguments.length === 1
			) {
				add(node.arguments[0], [ImportKind.VALUE, ImportKind.REQUIRE]);
			}
		}

		ts.forEachChild(node, visit);
	};

	visit(sourceFile);
	return references;
};

const determineReExportKinds = (node: ts.ExportDeclaration): ImportKind[] => {
	const kinds = [
		node.isTypeOnly ? ImportKind.TYPE : ImportKind.VALUE,
		ImportKind.RE_EXPORT,
	];

	if (node.exportClause) {
		kinds.push(
			ts.isNamespaceExport(node.exportClause)
				? ImportKind.NAMESPACE
				: ImportKind.NAMED
		);
	}

	return kinds;
};
