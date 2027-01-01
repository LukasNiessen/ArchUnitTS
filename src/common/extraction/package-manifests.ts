import fs from 'fs';
import path from 'path';
import { UserError } from '../error/errors';

/**
 * What a package.json declares about the packages its files may use.
 */
export type PackageManifest = {
	/** The absolute path of the package.json */
	file: string;
	/** The name of the package, if it has one */
	name?: string;
	/**
	 * The packages available at run time: `dependencies`, `peerDependencies`,
	 * `optionalDependencies` and `bundleDependencies`
	 */
	dependencies: Set<string>;
	/** The packages in `devDependencies` */
	devDependencies: Set<string>;
};

const DEPENDENCY_FIELDS = [
	'dependencies',
	'peerDependencies',
	'optionalDependencies',
	'bundleDependencies',
	'bundledDependencies',
] as const;

const namesIn = (value: unknown): string[] => {
	if (Array.isArray(value)) {
		return value.filter((name): name is string => typeof name === 'string');
	}
	if (typeof value === 'object' && value !== null) {
		return Object.keys(value);
	}
	return [];
};

/**
 * Reads the package.json files of a project, each one once.
 */
export class PackageManifests {
	private readonly byFolder = new Map<string, PackageManifest | undefined>();

	/**
	 * The package.json that the given file belongs to: the closest one in the file's
	 * folder or above it. A package.json without a name and without dependencies, such
	 * as `{ "type": "module" }` in a subfolder, only configures the files below it and is
	 * skipped.
	 *
	 * @param file an absolute file path
	 * @throws UserError when a package.json cannot be parsed
	 */
	public of(file: string): PackageManifest | undefined {
		return this.inFolder(path.dirname(file));
	}

	private inFolder(folder: string): PackageManifest | undefined {
		if (this.byFolder.has(folder)) {
			return this.byFolder.get(folder);
		}
		const parent = path.dirname(folder);
		const manifest =
			this.read(path.join(folder, 'package.json')) ??
			(parent !== folder ? this.inFolder(parent) : undefined);
		this.byFolder.set(folder, manifest);
		return manifest;
	}

	private read(file: string): PackageManifest | undefined {
		let content: string;
		try {
			content = fs.readFileSync(file, 'utf8');
		} catch {
			return undefined;
		}

		let json: Record<string, unknown>;
		try {
			json = JSON.parse(content);
		} catch (error) {
			throw new UserError(
				`Could not parse ${file}: ${(error as Error).message}. Rules about the dependencies in package.json need valid package.json files.`
			);
		}
		if (typeof json !== 'object' || json === null) {
			return undefined;
		}

		const name = typeof json.name === 'string' ? json.name : undefined;
		const dependencies = new Set(
			DEPENDENCY_FIELDS.flatMap((field) => namesIn(json[field]))
		);
		const devDependencies = new Set(namesIn(json.devDependencies));
		if (name === undefined && dependencies.size === 0 && devDependencies.size === 0) {
			return undefined;
		}
		return { file, name, dependencies, devDependencies };
	}
}

/**
 * The package with the types of a package: `@types/node` for `node`, and
 * `@types/babel__core` for `@babel/core`.
 */
export const typesPackageOf = (name: string): string =>
	`@types/${name.startsWith('@') ? name.slice(1).replace('/', '__') : name}`;
