import * as ts from 'typescript';
import * as path from 'path';
import fs from 'fs';
import {
	Edge,
	extractGraph,
	getProjectFiles,
	guessLocationOfTsconfig,
} from '../../common/extraction';
import { ClassInfo } from './interface';
import { CheckOptions, sharedLogger, TechnicalError } from '../../common';
import { CompilerOptions } from 'typescript';

/**
 * Enhanced class information including abstractness and dependency data
 */
export interface EnhancedClassInfo extends ClassInfo {
	isAbstract: boolean;
	isInterface: boolean;
	abstractMethods: string[];
	dependencies: ClassDependencyInfo;
}

/**
 * Dependency information for a class/file
 */
export interface ClassDependencyInfo {
	efferentCoupling: number; // outgoing dependencies (Ce)
	afferentCoupling: number; // incoming dependencies (Ca)
	outgoingDependencies: string[]; // files this class depends on
	incomingDependencies: string[]; // files that depend on this class
}

/**
 * File-level analysis result for distance metrics
 */
export interface FileAnalysisResult {
	filePath: string;
	classes: EnhancedClassInfo[];
	interfaces: number;
	abstractClasses: number;
	concreteClasses: number;
	totalTypes: number;
	dependencies: ClassDependencyInfo;
	sourceFile?: ts.SourceFile; // Optional source file for more detailed analysis
}

/**
 * Extracts class information from TypeScript source files for metrics calculation
 */
export function extractClassInfo(
	configFileName?: string,
	projectPath: string = process.cwd(),
	options?: CheckOptions
): ClassInfo[] {
	const logger = sharedLogger;

	logger?.debug(
		options?.logging,
		`Starting class extraction with config: ${configFileName || 'auto-detected'}`
	);
	logger?.info(options?.logging, `Project path: ${projectPath}`);

	// // Get program from tsconfig or create a default one
	// const configPath = tsConfigFilePath
	// 	? path.resolve(projectPath, tsConfigFilePath)
	// 	: path.resolve(projectPath, 'tsconfig.json');

	// logger?.info(options?.logging, `Using TypeScript config file: ${configPath}`);
	// logger?.debug(options?.logging, `Reading config file: ${configPath}`);

	// const configFile = ts.readConfigFile(configPath, ts.sys.readFile);
	// if (configFile.error) {
	// 	const error = `Error reading tsconfig file: ${configFile.error.messageText}`;
	// 	logger?.error(options?.logging, error);
	// 	throw new Error(error);
	// }

	// logger?.debug(options?.logging, 'Successfully read TypeScript configuration file');

	// const parsedConfig = ts.parseJsonConfigFileContent(
	// 	configFile.config,
	// 	ts.sys,
	// 	path.dirname(configPath),
	// 	{},
	// 	configPath
	// );

	// if (parsedConfig.errors.length > 0) {
	// 	const error = `Error parsing tsconfig file: ${parsedConfig.errors[0].messageText}`;
	// 	logger?.error(options?.logging, error);
	// 	throw new Error(error);
	// }

	// logger?.debug(options?.logging, 'Successfully parsed TypeScript configuration');
	// logger?.debug(
	// 	options?.logging,
	// 	`Compiler options: ${JSON.stringify(parsedConfig.options, null, 2).slice(0, 500)}...`
	// );
	// logger?.info(
	// 	options?.logging,
	// 	`Found ${parsedConfig.fileNames.length} files in project configuration`
	// );

	// logger?.debug(
	// 	options?.logging,
	// 	`Root files: ${parsedConfig.fileNames.slice(0, 10).join(', ')}${parsedConfig.fileNames.length > 10 ? `... and ${parsedConfig.fileNames.length - 10} more` : ''}`
	// );

	// logger?.debug(options?.logging, 'Creating TypeScript program');
	// const program = ts.createProgram({
	// 	rootNames: parsedConfig.fileNames,
	// 	options: parsedConfig.options,
	// });

	// const sourceFiles = program.getSourceFiles();

	const configFile = configFileName ?? guessLocationOfTsconfig(options);
	if (!configFile) {
		const error = 'Could not find configuration path';
		logger?.error(options?.logging, error);
		throw new TechnicalError(error);
	}

	logger?.info(options?.logging, `Using TypeScript config file: ${configFile}`);

	const config = ts.readConfigFile(configFile, (path: string) => {
		logger?.debug(options?.logging, `Reading config file: ${path}`);
		return fs.readFileSync(path).toString();
	});

	if (config.error) {
		logger?.error(
			options?.logging,
			`Invalid config file: ${config.error.messageText}`
		);
		throw new TechnicalError('invalid config path');
	}

	logger?.debug(options?.logging, 'Successfully parsed TypeScript configuration');

	const parsedConfig: CompilerOptions = config.config;
	logger?.debug(
		options?.logging,
		`Compiler options: ${JSON.stringify(parsedConfig, null, 2).slice(0, 500)}...`
	);

	const rootDir = path.dirname(path.resolve(configFile));
	logger?.info(options?.logging, `Project root directory: ${rootDir}`);

	const compilerHost = ts.createCompilerHost(parsedConfig);
	logger?.debug(options?.logging, 'Created TypeScript compiler host');

	const files = getProjectFiles(rootDir, compilerHost, config?.config);

	// --

	logger?.debug(options?.logging, 'Creating TypeScript program');
	const program = ts.createProgram({
		rootNames: files ?? [],
		options: parsedConfig,
		host: compilerHost,
	});

	const sourceFiles = program.getSourceFiles();

	logger?.info(
		options?.logging,
		`TypeScript program created with ${sourceFiles.length} source files`
	);

	// Filter out files from node_modules for logging purposes
	const projectFiles = sourceFiles.filter(
		(sf) => !sf.isDeclarationFile && !sf.fileName.includes('node_modules')
	);
	const declarationFiles = sourceFiles.filter((sf) => sf.isDeclarationFile);
	const nodeModulesFiles = sourceFiles.filter((sf) =>
		sf.fileName.includes('node_modules')
	);

	logger?.debug(options?.logging, `Project source files: ${projectFiles.length}`);
	logger?.debug(options?.logging, `Declaration files: ${declarationFiles.length}`);
	logger?.debug(options?.logging, `Node modules files: ${nodeModulesFiles.length}`);

	if (projectFiles.length === 0) {
		logger?.warn(
			options?.logging,
			'No project source files found - this might indicate a configuration issue'
		);
	}

	const classes: ClassInfo[] = [];
	let processedFiles = 0;

	logger?.debug(options?.logging, 'Starting class extraction from source files');

	// Process each source file
	for (const sourceFile of program.getSourceFiles()) {
		if (
			!sourceFile.isDeclarationFile &&
			!sourceFile.fileName.includes('node_modules')
		) {
			processedFiles++;
			logger?.debug(
				options?.logging,
				`Processing file ${processedFiles}/${projectFiles.length}: ${path.relative(projectPath, sourceFile.fileName)}`
			);

			const classesBeforeFile = classes.length;
			processSourceFile(sourceFile, program, classes);
			const classesAfterFile = classes.length;
			const classesFoundInFile = classesAfterFile - classesBeforeFile;

			if (classesFoundInFile > 0) {
				logger?.debug(
					options?.logging,
					`Found ${classesFoundInFile} class(es) in ${path.relative(projectPath, sourceFile.fileName)}`
				);
			}
		}
	}

	logger?.info(options?.logging, `Class extraction completed:`);
	logger?.info(options?.logging, `  - Total classes found: ${classes.length}`);
	logger?.info(options?.logging, `  - Files processed: ${processedFiles}`);

	if (classes.length === 0) {
		logger?.warn(
			options?.logging,
			'No classes found - this might indicate a pattern matching or file discovery issue'
		);
	}

	return classes;
}

function getClassName(node: ts.ClassDeclaration, filePath: string): string {
	if (node.name) {
		return node.name.text;
	}
	const isDefaultExport =
		node.modifiers?.some(
			(modifier) => modifier.kind === ts.SyntaxKind.DefaultKeyword
		) ?? false;
	const baseName = path.basename(filePath, path.extname(filePath));
	return isDefaultExport ? `default (${baseName})` : `anonymous (${baseName})`;
}

function processSourceFile(
	sourceFile: ts.SourceFile,
	program: ts.Program,
	classes: ClassInfo[],
	options?: CheckOptions
): void {
	const logger = sharedLogger;

	const relativeFileName = path.relative(process.cwd(), sourceFile.fileName);
	logger?.debug(options?.logging, `Analyzing source file: ${relativeFileName}`);

	let classesFoundInFile = 0;

	function visit(node: ts.Node): void {
		// Find class declarations
		if (ts.isClassDeclaration(node)) {
			classesFoundInFile++;
			const className = getClassName(node, relativeFileName);
			logger?.debug(options?.logging, `  Found class: ${className}`);

			const classInfo: ClassInfo = {
				name: className,
				filePath: relativeFileName,
				methods: [],
				fields: [],
				sourceFile: sourceFile,
			};

			let methodCount = 0;
			let fieldCount = 0;

			// Collect class properties/fields first so methods can resolve fields
			// declared later in the class
			node.members.forEach((member) => {
				if (ts.isPropertyDeclaration(member) && member.name) {
					fieldCount++;
					const fieldName = member.name.getText(sourceFile);
					classInfo.fields.push({
						name: fieldName,
						accessedBy: [],
					});
				}
			});

			// Process class methods
			node.members.forEach((member) => {
				if (ts.isMethodDeclaration(member) && member.name) {
					methodCount++;
					const methodName = member.name.getText(sourceFile);
					const accessedFields: string[] = [];

					// Analyze method body to find field accesses
					if (member.body) {
						logger?.debug(
							options?.logging,
							`    Analyzing method: ${methodName}`
						);
						findFieldAccesses(
							member.body,
							classInfo.fields.map((f) => f.name),
							accessedFields,
							className
						);

						if (accessedFields.length > 0) {
							logger?.debug(
								options?.logging,
								`      Method ${methodName} accesses fields: ${accessedFields.join(', ')}`
							);
						}
					}

					classInfo.methods.push({
						name: methodName,
						accessedFields: accessedFields,
					});

					// Update fields with methods that access them
					accessedFields.forEach((field) => {
						const fieldInfo = classInfo.fields.find((f) => f.name === field);
						if (fieldInfo && !fieldInfo.accessedBy.includes(methodName)) {
							fieldInfo.accessedBy.push(methodName);
						}
					});
				}
			});

			logger?.debug(
				options?.logging,
				`    Class ${className} has ${methodCount} methods and ${fieldCount} fields`
			);
			classes.push(classInfo);
		}

		ts.forEachChild(node, visit);
	}

	function findFieldAccesses(
		node: ts.Node,
		fields: string[],
		accessedFields: string[],
		className: string
	): void {
		if (
			ts.isPropertyAccessExpression(node) &&
			isOwnReceiver(node.expression, className)
		) {
			const propertyName = node.name.text;
			if (fields.includes(propertyName)) {
				if (!accessedFields.includes(propertyName)) {
					accessedFields.push(propertyName);
				}
			}
		}

		ts.isInterfaceDeclaration(node);

		ts.forEachChild(node, (child) =>
			findFieldAccesses(child, fields, accessedFields, className)
		);
	}

	visit(sourceFile);

	if (classesFoundInFile > 0) {
		logger?.debug(
			options?.logging,
			`  Total classes found in ${relativeFileName}: ${classesFoundInFile}`
		);
	} else {
		logger?.debug(options?.logging, `  No classes found in ${relativeFileName}`);
	}
}

/**
 * Enhanced class information extraction with abstractness and dependency analysis
 */
export async function extractEnhancedClassInfo(
	tsConfigFilePath?: string,
	projectPath: string = process.cwd(),
	options?: CheckOptions
): Promise<FileAnalysisResult[]> {
	// Get program from tsconfig or create a default one
	const configPath = tsConfigFilePath
		? path.resolve(projectPath, tsConfigFilePath)
		: path.resolve(projectPath, 'tsconfig.json');

	const configFile = ts.readConfigFile(configPath, ts.sys.readFile);
	if (configFile.error) {
		throw new Error(`Error reading tsconfig file: ${configFile.error.messageText}`);
	}

	const parsedConfig = ts.parseJsonConfigFileContent(
		configFile.config,
		ts.sys,
		path.dirname(configPath),
		{},
		configPath
	);

	if (parsedConfig.errors.length > 0) {
		throw new Error(
			`Error parsing tsconfig file: ${parsedConfig.errors[0].messageText}`
		);
	}

	const program = ts.createProgram({
		rootNames: parsedConfig.fileNames,
		options: parsedConfig.options,
	});

	// Extract dependency graph
	const dependencyGraph = await extractGraph(tsConfigFilePath || configPath, options);
	const projectRoot = path.dirname(configPath);

	const fileResults: FileAnalysisResult[] = [];

	// Process each source file
	for (const sourceFile of program.getSourceFiles()) {
		if (
			!sourceFile.isDeclarationFile &&
			!sourceFile.fileName.includes('node_modules')
		) {
			const result = processSourceFileEnhanced(
				sourceFile,
				program,
				dependencyGraph,
				projectRoot
			);
			if (result.totalTypes > 0) {
				// Only include files with classes/interfaces
				fileResults.push(result);
			}
		}
	}

	return fileResults;
}

function processSourceFileEnhanced(
	sourceFile: ts.SourceFile,
	program: ts.Program,
	dependencyGraph: Edge[],
	projectRoot: string
): FileAnalysisResult {
	const classes: EnhancedClassInfo[] = [];
	let interfaces = 0;
	let abstractClasses = 0;
	let concreteClasses = 0;

	function visit(node: ts.Node): void {
		// Find interface declarations
		if (ts.isInterfaceDeclaration(node) && node.name) {
			interfaces++;
		}

		// Find class declarations
		if (ts.isClassDeclaration(node)) {
			const className = getClassName(node, sourceFile.fileName);
			const isAbstract =
				node.modifiers?.some(
					(modifier) => modifier.kind === ts.SyntaxKind.AbstractKeyword
				) || false;

			if (isAbstract) {
				abstractClasses++;
			} else {
				concreteClasses++;
			}

			const classInfo: EnhancedClassInfo = {
				name: className,
				filePath: sourceFile.fileName,
				methods: [],
				fields: [],
				isAbstract: isAbstract,
				isInterface: false,
				abstractMethods: [],
				dependencies: calculateClassDependencies(
					sourceFile.fileName,
					dependencyGraph,
					projectRoot
				),
				sourceFile: sourceFile,
			};

			// Collect class properties/fields first so methods can resolve fields
			// declared later in the class
			node.members.forEach((member) => {
				if (ts.isPropertyDeclaration(member) && member.name) {
					const fieldName = member.name.getText(sourceFile);
					classInfo.fields.push({
						name: fieldName,
						accessedBy: [],
					});
				}
			});

			// Process class methods
			node.members.forEach((member) => {
				if (ts.isMethodDeclaration(member) && member.name) {
					const methodName = member.name.getText(sourceFile);
					const isAbstractMethod =
						member.modifiers?.some(
							(modifier) => modifier.kind === ts.SyntaxKind.AbstractKeyword
						) || false;
					if (isAbstractMethod) {
						classInfo.abstractMethods.push(methodName);
					}

					const accessedFields: string[] = [];

					// Analyze method body to find field accesses
					if (member.body) {
						findFieldAccessesInMethod(
							member.body,
							classInfo.fields.map((f) => f.name),
							accessedFields,
							className
						);
					}

					classInfo.methods.push({
						name: methodName,
						accessedFields: accessedFields,
					});

					// Update fields with methods that access them
					accessedFields.forEach((field) => {
						const fieldInfo = classInfo.fields.find((f) => f.name === field);
						if (fieldInfo && !fieldInfo.accessedBy.includes(methodName)) {
							fieldInfo.accessedBy.push(methodName);
						}
					});
				}
			});

			classes.push(classInfo);
		}

		ts.forEachChild(node, visit);
	}

	visit(sourceFile);
	const totalTypes = interfaces + abstractClasses + concreteClasses;
	const fileDependencies = calculateClassDependencies(
		sourceFile.fileName,
		dependencyGraph,
		projectRoot
	);
	return {
		filePath: sourceFile.fileName,
		classes,
		interfaces,
		abstractClasses,
		concreteClasses,
		totalTypes,
		dependencies: fileDependencies,
		sourceFile, // Include the sourceFile for file-wise analysis
	};
}

function calculateClassDependencies(
	filePath: string,
	dependencyGraph: Edge[],
	projectRoot: string
): ClassDependencyInfo {
	const normalizeForComparison = (candidate: string): string => {
		const absolutePath = path.isAbsolute(candidate)
			? candidate
			: path.resolve(projectRoot, candidate);
		const normalizedPath = path.normalize(absolutePath);
		return process.platform === 'win32'
			? normalizedPath.toLowerCase()
			: normalizedPath;
	};
	const normalizedPath = normalizeForComparison(filePath);
	const internalDependencies = dependencyGraph.filter((edge) => {
		if (edge.external) {
			return false;
		}

		return (
			normalizeForComparison(edge.source) !== normalizeForComparison(edge.target)
		);
	});

	// Find outgoing dependencies (efferent coupling)
	const outgoingDependencies = internalDependencies
		.filter((edge) => {
			return normalizeForComparison(edge.source) === normalizedPath;
		})
		.map((edge) => normalizeForComparison(edge.target));

	// Find incoming dependencies (afferent coupling)
	const incomingDependencies = internalDependencies
		.filter((edge) => {
			return normalizeForComparison(edge.target) === normalizedPath;
		})
		.map((edge) => normalizeForComparison(edge.source));
	const uniqueOutgoingDependencies = [...new Set(outgoingDependencies)];
	const uniqueIncomingDependencies = [...new Set(incomingDependencies)];

	return {
		efferentCoupling: uniqueOutgoingDependencies.length,
		afferentCoupling: uniqueIncomingDependencies.length,
		outgoingDependencies: uniqueOutgoingDependencies,
		incomingDependencies: uniqueIncomingDependencies,
	};
}

function findFieldAccessesInMethod(
	node: ts.Node,
	fields: string[],
	accessedFields: string[],
	className: string
): void {
	if (
		ts.isPropertyAccessExpression(node) &&
		isOwnReceiver(node.expression, className)
	) {
		const propertyName = node.name.text;
		if (fields.includes(propertyName)) {
			if (!accessedFields.includes(propertyName)) {
				accessedFields.push(propertyName);
			}
		}
	}

	ts.forEachChild(node, (child) =>
		findFieldAccessesInMethod(child, fields, accessedFields, className)
	);
}

// A field of this class is read through `this`, or through the class name for static fields.
function isOwnReceiver(expression: ts.Expression, className: string): boolean {
	return (
		expression.kind === ts.SyntaxKind.ThisKeyword ||
		(ts.isIdentifier(expression) && expression.text === className)
	);
}
