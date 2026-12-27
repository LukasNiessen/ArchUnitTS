import { ImportKind } from '../util/import-kinds';

export type Edge = {
	source: string;
	target: string;
	external: boolean;
	importKinds: ImportKind[];
	/** The module specifier as written in the source file, e.g. `'../db/db'`. Not set on self-edges. */
	specifier?: string;
	/** 1-based line of the import, re-export or call in the source file. Not set on self-edges. */
	line?: number;
	/** 1-based column of the import, re-export or call in the source file. Not set on self-edges. */
	column?: number;
};

export type Graph = Edge[];
