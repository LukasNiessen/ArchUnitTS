import ts from 'typescript';
import { ModuleReference } from './module-references';

/** A file of a TypeScript program with the modules it references. */
export type ScannedSourceFile = {
	fileName: string;
	references: ModuleReference[];
};

/**
 * Internal properties of TypeScript's source files that scanning relies on. Should a
 * TypeScript version rename `imports`, no syntax tree is released: the result stays the
 * same, it just needs as much memory as a full program again.
 */
type ProgramSourceFile = ts.SourceFile & {
	/** Set when the program has collected the imports of the file. */
	imports?: readonly ts.Node[];
	/** The positions where lines start, computed from the text when first needed. */
	lineMap?: readonly number[];
	/** Set on a copy of a package that the program redirects to the first copy it found. */
	redirectInfo?: { redirectTarget: ts.SourceFile };
};

/** Replaces the statements of a released syntax tree. */
const releasedStatements = ts.factory.createNodeArray<ts.Statement>([]);

/**
 * The files of the program TypeScript creates for `rootNames`, in program order, each
 * with the module references `referencesOf` finds in it.
 *
 * The result is the same as calling `referencesOf` for every file of
 * `ts.createProgram(...).getSourceFiles()`, but the syntax trees are not all kept in
 * memory at once. A program keeps every tree it parses (5 GB for the 12,000 files of
 * vscode), and the program needs a file's tree only until it has read the file's
 * imports. So the references of each file are collected right then, and the statements
 * of its tree are released.
 */
export const scanSourceFiles = (
	rootNames: readonly string[],
	options: ts.CompilerOptions,
	host: ts.CompilerHost,
	referencesOf: (sourceFile: ts.SourceFile) => ModuleReference[]
): ScannedSourceFile[] => {
	const referencesByFile = new Map<ts.SourceFile, ModuleReference[]>();
	const parseOptions = new Map<
		ts.SourceFile,
		ts.ScriptTarget | ts.CreateSourceFileOptions
	>();
	let unreleasedFiles: ProgramSourceFile[] = [];

	const release = (sourceFile: ProgramSourceFile): void => {
		referencesByFile.set(sourceFile, referencesOf(sourceFile));
		(sourceFile as { statements: ts.NodeArray<ts.Statement> }).statements =
			releasedStatements;
		sourceFile.lineMap = undefined;
	};

	const getSourceFile: ts.CompilerHost['getSourceFile'] = (
		fileName,
		languageVersionOrOptions,
		onError,
		shouldCreateNewSourceFile
	) => {
		// The program reads a file's imports right after parsing it, before it asks for
		// the files those import, so most files are released at the next request.
		unreleasedFiles = unreleasedFiles.filter((sourceFile) => {
			if (sourceFile.imports === undefined) {
				return true;
			}
			release(sourceFile);
			return false;
		});

		const sourceFile = host.getSourceFile(
			fileName,
			languageVersionOrOptions,
			onError,
			shouldCreateNewSourceFile
		);
		if (sourceFile !== undefined && !parseOptions.has(sourceFile)) {
			parseOptions.set(sourceFile, languageVersionOrOptions);
			unreleasedFiles.push(sourceFile);
		}
		return sourceFile;
	};

	/**
	 * A tree to collect the references of a file from when it was not released itself.
	 * A redirect stands for a second copy of a package (same name and version) and reads
	 * the tree of the first copy under its own name. When that tree is already released,
	 * the first copy is parsed again.
	 */
	const treeOf = (sourceFile: ProgramSourceFile): ts.SourceFile => {
		const target = sourceFile.redirectInfo?.redirectTarget;
		if (target === undefined || target.statements !== releasedStatements) {
			return sourceFile;
		}
		const reparsed = host.getSourceFile(
			target.fileName,
			parseOptions.get(target) as ts.ScriptTarget | ts.CreateSourceFileOptions
		);
		return reparsed === undefined
			? sourceFile
			: (Object.create(reparsed, {
					fileName: { value: sourceFile.fileName },
				}) as ts.SourceFile);
	};

	const program = ts.createProgram({
		rootNames,
		options,
		host: { ...host, getSourceFile },
	});

	return program.getSourceFiles().map((sourceFile) => ({
		fileName: sourceFile.fileName,
		references: referencesByFile.get(sourceFile) ?? referencesOf(treeOf(sourceFile)),
	}));
};
