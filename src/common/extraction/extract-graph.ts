import ts, { CompilerHost, TypeAcquisition, CompilerOptions } from 'typescript';
import fs from 'fs';
import path from 'path';
import { Edge } from './graph';
import { TechnicalError } from '../error/errors';
import { isInNodeModules, normalizeWindowsPaths } from '../util/path-utils';
import { ImportPathsResolver } from '@zerollup/ts-helpers';
import { collectModuleReferences, ModuleReference } from './module-references';
import { scanSourceFiles } from './scan-source-files';
import {
	classifyExternalModule,
	ExternalModuleReference,
	isTypeOnlyReference,
	recordExternalModules,
} from './external-modules';
import { CheckOptions, sharedLogger } from '..';

// Constant to control whether node_modules files should be excluded from the graph
// TODO: introduce a .archignore file instead a la .gitignore
const EXCLUDE_NODE_MODULES = true;
const EXCLUDE_DIST = true;
const REFERENCED_CONFIG_ERROR_GUIDANCE =
	'Starting with ArchUnitTS 2.5.0, checks fail when a referenced TypeScript config cannot be loaded, preventing rules from running against an incomplete dependency graph. ' +
	'To continue with the remaining configs, pass { ignoreReferencedConfigErrors: true } to check() or toPassAsync(). This may produce a partial graph. ' +
	'See https://github.com/LukasNiessen/ArchUnitTS#referenced-typescript-config-errors';

// Logger instance for debugging graph extraction
const logger = sharedLogger;

export const guessLocationOfTsconfig = (options?: CheckOptions): string | undefined => {
	logger?.debug(
		options?.logging,
		'Starting tsconfig.json discovery from current directory'
	);
	const result = guessLocationOfTsconfigRecursively('.');
	if (result) {
		logger?.debug(options?.logging, `Found tsconfig.json at: ${result}`);
	} else {
		logger?.warn(
			options?.logging,
			'No tsconfig.json found in current directory tree'
		);
	}
	return result;
};

/**
 * The absolute folder that the file paths in the graph are relative to: the folder of
 * the given tsconfig, or of the one found from the working directory upwards.
 */
export const projectRootOf = (configFileName?: string): string | undefined => {
	const configFile = configFileName ?? guessLocationOfTsconfig();
	return configFile ? path.dirname(path.resolve(configFile)) : undefined;
};

const guessLocationOfTsconfigRecursively = (
	pathName: string,
	options?: CheckOptions
): string | undefined => {
	logger?.debug(
		options?.logging,
		`Searching for tsconfig.json in directory: ${path.resolve(pathName)}`
	);

	const dir = fs.readdirSync(pathName);
	logger?.debug(options?.logging, `Directory contents: ${dir.join(', ')}`);

	// First check if tsconfig exists in the current directory
	const tsconfigFileName = dir.find(
		(fileName) => path.basename(fileName) === 'tsconfig.json'
	);
	if (tsconfigFileName) {
		const resolvedPath = path.resolve(pathName, 'tsconfig.json');
		logger?.debug(options?.logging, `Found tsconfig.json at: ${resolvedPath}`);
		return resolvedPath;
	}

	// If not, go up one level
	const levelUp = path.resolve(pathName, '..');
	logger?.debug(options?.logging, `tsconfig.json not found, moving up to: ${levelUp}`);

	// Stop if we've reached the filesystem root
	if (path.relative(levelUp, pathName) === '') {
		logger?.debug(options?.logging, 'Reached filesystem root, stopping search');
		return undefined;
	}

	// Continue recursively
	return guessLocationOfTsconfigRecursively(levelUp);
};

export const getProjectFiles = (
	rootDir: string,
	compilerHost: CompilerHost,
	config: CompilerOptions & TypeAcquisition,
	options?: CheckOptions
): string[] => {
	logger?.debug(
		options?.logging,
		`Getting project files from root directory: ${rootDir}`
	);
	logger?.debug(
		options?.logging,
		`Include patterns: ${JSON.stringify(config.include)}`
	);
	logger?.debug(
		options?.logging,
		`Exclude patterns: ${JSON.stringify(config.exclude)}`
	);

	if (!compilerHost.readDirectory) {
		const error = 'compiler host is missing readDirectory method';
		logger?.error(options?.logging, error);
		throw new TechnicalError(error);
	}

	const files = compilerHost.readDirectory(
		rootDir,
		['ts', 'tsx'], // TODO: include js
		config.exclude ?? [],
		config.include ?? []
	);

	if (!files) {
		const error = 'compiler could not resolve project files';
		logger?.error(options?.logging, error);
		throw new TechnicalError(error);
	}

	logger?.info(options?.logging, `Found ${files.length} TypeScript files in project`);
	logger?.debug(
		options?.logging,
		`Project files: ${files.slice(0, 10).join(', ')}${files.length > 10 ? `... and ${files.length - 10} more` : ''}`
	);

	return files;
};

type ProjectConfigContext = {
	parsedConfig: ts.ParsedCommandLine;
	fileNames: Set<string>;
};

const normalizeFileIdentity = (fileName: string): string => {
	const normalized = path.normalize(path.resolve(fileName));
	return process.platform === 'win32' ? normalized.toLowerCase() : normalized;
};

const loadProjectConfigContexts = (
	configFileName: string,
	options?: CheckOptions
): ProjectConfigContext[] => {
	const contexts: ProjectConfigContext[] = [];
	const visitedConfigs = new Set<string>();
	const handleConfigError = (message: string, isRootConfig: boolean): void => {
		if (!isRootConfig && options?.ignoreReferencedConfigErrors) {
			logger?.warn(
				options.logging,
				`${message}. Skipping this referenced config because ignoreReferencedConfigErrors is enabled.`
			);
			return;
		}

		const technicalErrorMessage = isRootConfig
			? message
			: `${message}\n\n${REFERENCED_CONFIG_ERROR_GUIDANCE}`;
		logger?.error(options?.logging, technicalErrorMessage);
		throw new TechnicalError(technicalErrorMessage);
	};

	const visitConfig = (candidate: string, isRootConfig = false): void => {
		const resolvedConfig = path.resolve(candidate);
		const configIdentity = normalizeFileIdentity(resolvedConfig);
		if (visitedConfigs.has(configIdentity)) {
			return;
		}
		visitedConfigs.add(configIdentity);

		const config = ts.readConfigFile(resolvedConfig, ts.sys.readFile);
		if (config.error) {
			const message = `Could not read TypeScript config ${resolvedConfig}: ${formatDiagnostic(config.error)}`;
			handleConfigError(message, isRootConfig);
			return;
		}

		const parsedConfig = ts.parseJsonConfigFileContent(
			config.config,
			ts.sys,
			path.dirname(resolvedConfig),
			{},
			resolvedConfig
		);
		if (parsedConfig.errors.length > 0) {
			const diagnostics = parsedConfig.errors.map(formatDiagnostic).join('; ');
			const message = `Invalid TypeScript config ${resolvedConfig}: ${diagnostics}`;
			handleConfigError(message, isRootConfig);
			return;
		}

		contexts.push({
			parsedConfig,
			fileNames: new Set(parsedConfig.fileNames.map(normalizeFileIdentity)),
		});

		for (const reference of parsedConfig.projectReferences ?? []) {
			visitConfig(ts.resolveProjectReferencePath(reference));
		}
	};

	visitConfig(configFileName, true);
	return contexts;
};

const formatDiagnostic = (diagnostic: ts.Diagnostic): string =>
	ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n');

const graphCache: Map<string, Promise<Edge[]>> = new Map();

const graphCacheKey = (configFile: string, options: CheckOptions | undefined): string =>
	JSON.stringify([
		// Absolute: a relative path, or none at all, names another project as soon as the
		// working directory changes.
		path.resolve(configFile),
		options?.ignoreReferencedConfigErrors ?? false,
		options?.extendedDependencies !== false,
	]);

export const clearGraphCache = (options?: CheckOptions): void => {
	const cacheSize = graphCache.size;
	graphCache.clear();
	logger?.debug(
		options?.logging,
		`Cleared graph cache (previously contained ${cacheSize} entries)`
	);
};

export const extractGraph = async (
	configFileName?: string,
	options?: CheckOptions
): Promise<Edge[]> => {
	logger?.debug(
		options?.logging,
		`Starting graph extraction with config: ${configFileName || 'auto-detected'}`
	);

	if (options?.clearCache) {
		logger?.debug(options?.logging, 'Clearing graph cache');
		clearGraphCache();
	}

	const configFile = configFileName ?? guessLocationOfTsconfig(options);
	if (!configFile) {
		const error = 'Could not find configuration path';
		logger?.error(options?.logging, error);
		throw new TechnicalError(error);
	}

	const cacheKey = graphCacheKey(configFile, options);
	const cachedResult = graphCache.get(cacheKey);
	if (cachedResult) {
		logger?.debug(options?.logging, 'Using cached graph extraction result');
		return cachedResult;
	}

	logger?.debug(options?.logging, 'No cached result found, computing new graph');
	const computedResult = extractGraphUncached(configFile, options);
	graphCache.set(cacheKey, computedResult);
	const result = await computedResult;
	logger?.info(
		options?.logging,
		`Graph extraction completed with ${result.length} edges`
	);
	return result;
};

const extractGraphUncached = async (
	configFile: string,
	options?: CheckOptions
): Promise<Edge[]> => {
	logger?.debug(options?.logging, 'Starting uncached graph extraction');

	logger?.info(options?.logging, `Using TypeScript config file: ${configFile}`);

	const configContexts = loadProjectConfigContexts(configFile, options);
	const parsedConfig: CompilerOptions = configContexts[0].parsedConfig.options;
	logger?.debug(options?.logging, 'Successfully parsed TypeScript configuration');
	logger?.debug(
		options?.logging,
		`Compiler options: ${JSON.stringify(parsedConfig, null, 2).slice(0, 500)}...`
	);

	const rootDir = projectRootOf(configFile) as string;
	logger?.info(options?.logging, `Project root directory: ${rootDir}`);

	// Computed once per file: the edges then share one path string per file instead of
	// each keeping its own (346,000 strings in the cached graph of vscode).
	const relativePaths = new Map<string, string>();
	const relativeToRoot = (fileName: string): string => {
		let relativePath = relativePaths.get(fileName);
		if (relativePath === undefined) {
			relativePath = path.relative(rootDir, fileName);
			relativePaths.set(fileName, relativePath);
		}
		return relativePath;
	};

	const compilerHost = ts.createCompilerHost(parsedConfig);
	logger?.debug(options?.logging, 'Created TypeScript compiler host');

	// One module resolution cache per compiler options, as TypeScript's own program has.
	// Resolving each import from scratch looked up the same directories and package.json
	// files again for every file (168,000 imports in vscode).
	const resolutionCaches = new Map<CompilerOptions, ts.ModuleResolutionCache>();
	const resolveModule = (
		moduleName: string,
		containingFile: string,
		compilerOptions: CompilerOptions
	): ts.ResolvedModuleFull | undefined => {
		let cache = resolutionCaches.get(compilerOptions);
		if (cache === undefined) {
			cache = ts.createModuleResolutionCache(
				compilerHost.getCurrentDirectory(),
				(fileName) => compilerHost.getCanonicalFileName(fileName),
				compilerOptions
			);
			resolutionCaches.set(compilerOptions, cache);
		}
		return ts.resolveModuleName(
			moduleName,
			containingFile,
			compilerOptions,
			compilerHost,
			cache
		).resolvedModule;
	};

	const files = [
		...new Set(configContexts.flatMap((context) => context.parsedConfig.fileNames)),
	];

	const referencesOf = (sourceFile: ts.SourceFile): ModuleReference[] => {
		const isProjectFile = !sourceFile.fileName.includes('node_modules');

		// Project files are searched completely: re-exports, import-equals, dynamic
		// imports, require() and inline type imports count, not only top-level import
		// declarations. `extendedDependencies: false` goes back to the import
		// declarations only. Files outside the project (node_modules, TypeScript's lib
		// files) always keep the cheap top-level import scan.
		return collectModuleReferences(sourceFile, {
			complete: isProjectFile && options?.extendedDependencies !== false,
		});
	};

	// The files of the TypeScript program with their references, collected while the
	// program is created so that it never has to hold all syntax trees at once.
	logger?.debug(options?.logging, 'Creating TypeScript program');
	const sourceFiles = scanSourceFiles(files, parsedConfig, compilerHost, referencesOf);

	logger?.info(
		options?.logging,
		`TypeScript program created with ${sourceFiles.length} source files`
	);

	// Filter out files from node_modules for logging purposes
	const projectFiles = sourceFiles.filter(
		(sf) => !sf.fileName.includes('node_modules')
	);
	const nodeModulesFiles = sourceFiles.filter((sf) =>
		sf.fileName.includes('node_modules')
	);

	logger?.debug(options?.logging, `Project source files: ${projectFiles.length}`);
	logger?.debug(options?.logging, `Node modules files: ${nodeModulesFiles.length}`);

	if (projectFiles.length === 0) {
		logger?.warn(
			options?.logging,
			'No project source files found - this might indicate a configuration issue'
		);
	}

	const imports: Edge[] = [];
	const externalModules: ExternalModuleReference[] = [];
	let processedFiles = 0;
	let skippedImports = 0;
	let erroredImports = 0;

	logger?.debug(options?.logging, 'Starting import analysis');

	for (const sourceFile of sourceFiles) {
		const isProjectFile = !sourceFile.fileName.includes('node_modules');
		const sourceConfigs = configContexts.filter((context) =>
			context.fileNames.has(normalizeFileIdentity(sourceFile.fileName))
		);
		const sourceCompilerOptions =
			sourceConfigs.length > 0
				? sourceConfigs.map((context) => context.parsedConfig.options)
				: [parsedConfig];

		if (isProjectFile) {
			processedFiles++;
			logger?.debug(
				options?.logging,
				`Processing file ${processedFiles}/${projectFiles.length}: ${path.relative(rootDir, sourceFile.fileName)}`
			);
		}

		for (const reference of sourceFile.references) {
			try {
				const normalizedSourceFileName = relativeToRoot(sourceFile.fileName);

				const module = reference.specifier;

				logger?.debug(
					options?.logging,
					`Processing import: "${module}" in ${normalizedSourceFileName}`
				);

				// A file may belong to multiple referenced projects (for example, app
				// and Vitest configs). Resolve it in every applicable compiler context
				// so reference order cannot hide a valid edge.
				const resolvedModules = new Map<string, ts.ResolvedModuleFull>();
				for (const compilerOptions of sourceCompilerOptions) {
					try {
						let resolvedModule = resolveModule(
							module,
							sourceFile.fileName,
							compilerOptions
						);

						if (resolvedModule === undefined) {
							const resolver = new ImportPathsResolver(compilerOptions);
							const suggestion = resolver.getImportSuggestions(
								module,
								path.dirname(normalizedSourceFileName)
							);
							const bestGuess = suggestion?.[0];
							if (bestGuess && bestGuess !== module) {
								logger?.debug(
									options?.logging,
									`Import path resolved from "${module}" to "${bestGuess}"`
								);
								resolvedModule = resolveModule(
									bestGuess,
									sourceFile.fileName,
									compilerOptions
								);
							}
						}

						if (resolvedModule) {
							const resolutionIdentity = `${normalizeFileIdentity(
								resolvedModule.resolvedFileName
							)}:${resolvedModule.isExternalLibraryImport ?? false}`;
							resolvedModules.set(resolutionIdentity, resolvedModule);
						}
					} catch (importError) {
						erroredImports++;
						logger?.warn(
							options?.logging,
							`Error resolving import "${module}" in ${normalizedSourceFileName}: ${importError}`
						);
					}
				}

				// Packages and built-ins are kept next to the graph, which only has edges
				// between files, for the rules about external modules.
				const externalModule = isProjectFile
					? classifyExternalModule(
							module,
							[...resolvedModules.values()],
							sourceCompilerOptions
						)
					: undefined;
				if (externalModule !== undefined) {
					externalModules.push({
						source: normalizeWindowsPaths(normalizedSourceFileName),
						...externalModule,
						specifier: module,
						importKinds: reference.importKinds,
						typeOnly: isTypeOnlyReference(reference, sourceCompilerOptions),
						line: reference.line,
						column: reference.column,
					});
				}

				if (resolvedModules.size === 0) {
					logger?.debug(
						options?.logging,
						`Could not resolve module "${module}" from ${normalizedSourceFileName}`
					);
					skippedImports++;
					continue;
				}

				for (const resolvedModule of resolvedModules.values()) {
					const { resolvedFileName, isExternalLibraryImport } = resolvedModule;
					const normalizedTargetFileName = relativeToRoot(resolvedFileName);

					logger?.debug(
						options?.logging,
						`Resolved "${module}" to: ${normalizedTargetFileName} (external: ${isExternalLibraryImport})`
					);

					// Skip node_modules files if configured so
					if (
						EXCLUDE_NODE_MODULES &&
						normalizedTargetFileName.startsWith('node_modules')
					) {
						logger?.debug(
							options?.logging,
							`Excluding node_modules file: ${normalizedTargetFileName}`
						);
						skippedImports++;
						continue;
					}
					// Skip dist files if configured so
					if (EXCLUDE_DIST && normalizedTargetFileName.startsWith('dist')) {
						logger?.debug(
							options?.logging,
							`Excluding dist file: ${normalizedTargetFileName}`
						);
						skippedImports++;
						continue;
					}

					const edge: Edge = {
						source: normalizeWindowsPaths(normalizedSourceFileName),
						target: normalizeWindowsPaths(normalizedTargetFileName),
						// TypeScript marks every module it finds through node_modules as an
						// external library, workspace packages that are only linked there
						// included. Their files are part of the project, like any other.
						external:
							(isExternalLibraryImport ?? false) &&
							isInNodeModules(resolvedFileName),
						importKinds: reference.importKinds,
						specifier: reference.specifier,
						line: reference.line,
						column: reference.column,
					};

					imports.push(edge);
				}

				if (imports.length % 100 === 0) {
					logger?.debug(
						options?.logging,
						`Processed ${imports.length} imports so far...`
					);
				}
			} catch (importError) {
				// Skip this import if there's an error processing it
				erroredImports++;
				logger?.warn(
					options?.logging,
					`Error processing import in ${path.relative(rootDir, sourceFile.fileName)}: ${importError}`
				);
			}
		}
	}

	// Add self-referencing edges for all project files to ensure they appear in the graph
	// This is crucial for files that don't import other project files
	logger?.debug(
		options?.logging,
		'Adding self-referencing edges for all project files'
	);

	for (const sourceFile of projectFiles) {
		const normalizedFileName = normalizeWindowsPaths(
			relativeToRoot(sourceFile.fileName)
		);

		// Skip node_modules files if configured so
		//console.log('resolvedFileName:', resolvedFileName);
		//console.log('normalizedTargetFileName:', normalizedTargetFileName);
		if (EXCLUDE_NODE_MODULES && normalizedFileName.startsWith('node_modules')) {
			logger?.debug(
				options?.logging,
				`Excluding node_modules file: ${normalizedFileName}`
			);
			skippedImports++;
			continue;
		}
		// Skip dist files if configured so
		if (EXCLUDE_DIST && normalizedFileName.startsWith('dist')) {
			logger?.debug(options?.logging, `Excluding dist file: ${normalizedFileName}`);
			skippedImports++;
			continue;
		}

		// Add self-referencing edge for every project file
		const selfEdge: Edge = {
			source: normalizedFileName,
			target: normalizedFileName,
			external: false,
			importKinds: [], // Self-reference has no import kinds
		};

		imports.push(selfEdge);
	}

	if (projectFiles.length === 0) {
		logger?.warn(
			options?.logging,
			'No project files found - this might indicate a configuration or file discovery issue'
		);
	}

	logger?.info(options?.logging, `Import analysis completed:`);
	logger?.info(options?.logging, `  - Total edges found: ${imports.length}`);
	logger?.info(options?.logging, `  - Files processed: ${processedFiles}`);
	logger?.info(options?.logging, `  - Imports skipped: ${skippedImports}`);
	logger?.info(options?.logging, `  - Import errors: ${erroredImports}`);

	recordExternalModules(imports, { root: rootDir, references: externalModules });
	return imports;
};
