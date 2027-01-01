import {
	ArchRule,
	Checkable,
	CheckOptions,
	describeThreshold,
} from '../../../common/fluentapi';
import { Violation, EmptyTestViolation } from '../../../common/assertion';
import { sharedLogger } from '../../../common/util';
import {
	Abstractness,
	Instability,
	DistanceFromMainSequence,
	DistanceMetric,
	calculateDistanceMetricsForProject,
	CouplingFactor,
	NormalizedDistance,
} from '../../calculation';
import { extractEnhancedClassInfo, FileAnalysisResult } from '../../extraction';
import { MetricComparison } from '../types';
import type { ExportOptions, ProjectMetricsSummary } from '../export-utils';
import * as path from 'path';
import type { MetricsBuilder } from './metrics-things';
import {
	Filter,
	matchesPattern,
	matchesPatternClassInfo,
	RegexFactory,
} from '../../../common';

/**
 * A file whose distance metric value does not meet the threshold
 */
export class DistanceViolation implements Violation {
	constructor(
		readonly filePath: string,
		readonly metric: string,
		readonly metricValue: number,
		readonly threshold: number,
		readonly comparison: MetricComparison,
		readonly message: string
	) {}
}

/**
 * A file that lies in the zone of pain or the zone of uselessness
 */
export class ZoneViolation implements Violation {
	constructor(
		readonly filePath: string,
		readonly metric: 'zone-of-pain' | 'zone-of-uselessness',
		readonly abstractness: number,
		readonly instability: number,
		readonly message: string
	) {}
}

/**
 * Project summary for distance metrics
 */
export interface DistanceMetricsSummary {
	totalFiles: number;
	averageAbstractness: number;
	averageInstability: number;
	averageDistance: number;
	averageCouplingFactor: number;
	averageNormalizedDistance: number;
	filesOnMainSequence: number;
}

/**
 * Builder for distance metrics like abstractness, instability, and distance from main sequence
 */
export class DistanceMetricsBuilder {
	private targetFile?: string;
	private targetFolder?: string;
	readonly tsConfigFilePath?: string;
	private readonly inheritedFilters: Filter[];

	constructor(source?: string | MetricsBuilder) {
		if (typeof source === 'string' || source === undefined) {
			this.tsConfigFilePath = source;
			this.inheritedFilters = [];
		} else {
			this.tsConfigFilePath = source.tsConfigFilePath;
			this.inheritedFilters = source.getFiltersAsFilterArray();
		}
	}

	/**
	 * Target a specific file for distance metrics analysis
	 */
	public forFile(fileName: string): DistanceMetricsBuilder {
		this.targetFile = fileName;
		return this;
	}

	/**
	 * Target files in a specific folder for distance metrics analysis
	 */
	public inFolder(folderPath: string): DistanceMetricsBuilder {
		this.targetFolder = folderPath;
		return this;
	}

	/**
	 * Configure abstractness metric (A)
	 */
	public abstractness(): DistanceThresholdBuilder {
		return new DistanceThresholdBuilder(
			this.tsConfigFilePath,
			new Abstractness(),
			this.targetFile,
			this.targetFolder
		);
	}

	/**
	 * Configure instability metric (I)
	 */
	public instability(): DistanceThresholdBuilder {
		return new DistanceThresholdBuilder(
			this.tsConfigFilePath,
			new Instability(),
			this.targetFile,
			this.targetFolder
		);
	}

	/**
	 * Configure distance from main sequence metric (D)
	 */
	public distanceFromMainSequence(): DistanceThresholdBuilder {
		return new DistanceThresholdBuilder(
			this.tsConfigFilePath,
			new DistanceFromMainSequence(),
			this.targetFile,
			this.targetFolder
		);
	}

	/**
	 * Configure coupling factor metric (CF)
	 */
	public couplingFactor(): DistanceThresholdBuilder {
		return new DistanceThresholdBuilder(
			this.tsConfigFilePath,
			new CouplingFactor(),
			this.targetFile,
			this.targetFolder
		);
	}

	/**
	 * Configure normalized distance metric (ND)
	 */
	public normalizedDistance(): DistanceThresholdBuilder {
		return new DistanceThresholdBuilder(
			this.tsConfigFilePath,
			new NormalizedDistance(),
			this.targetFile,
			this.targetFolder
		);
	}

	/**
	 * Check if components are not in the Zone of Pain (concrete & stable)
	 */
	public notInZoneOfPain(): ZoneCondition {
		return new ZoneCondition(
			this.tsConfigFilePath,
			'zone-of-pain',
			this.targetFile,
			this.targetFolder
		);
	}

	/**
	 * Check if components are not in the Zone of Uselessness (abstract & unstable)
	 */
	public notInZoneOfUselessness(): ZoneCondition {
		return new ZoneCondition(
			this.tsConfigFilePath,
			'zone-of-uselessness',
			this.targetFile,
			this.targetFolder
		);
	}

	/**
	 * Calculate comprehensive distance metrics summary
	 */
	public async summary(): Promise<DistanceMetricsSummary> {
		const results = await calculateDistanceMetricsForProject(
			this.tsConfigFilePath,
			undefined,
			undefined,
			(result) =>
				matchesDistanceFilters(
					result,
					this.inheritedFilters,
					this.targetFile,
					this.targetFolder
				)
		);
		return results.projectSummary;
	}

	/**
	 * Export distance metrics summary as HTML file
	 */
	public async exportAsHTML(
		outputPath?: string,
		options?: Partial<ExportOptions>
	): Promise<void> {
		const { MetricsExporter } = await import('../export-utils');
		const summary = await this.summary();

		const projectSummary: ProjectMetricsSummary = {
			distance: summary,
		};

		// Set default output path if not provided
		const defaultPath = path.join('reports', 'distance-metrics-report.html');
		const finalOutputPath = outputPath || defaultPath;

		const exportOptions = {
			outputPath: finalOutputPath.endsWith('.html')
				? finalOutputPath
				: finalOutputPath + '.html',
			title: 'Distance Metrics Report',
			includeTimestamp: true,
			...options,
		};

		await MetricsExporter.exportAsHTML(projectSummary, exportOptions);
	}
}

/**
 * Builder for configuring distance metric thresholds
 */
export class DistanceThresholdBuilder {
	constructor(
		readonly tsConfigFilePath: string | undefined,
		readonly metric: DistanceMetric,
		readonly targetFile?: string,
		readonly targetFolder?: string
	) {}

	/**
	 * Metric should be above the specified threshold (>)
	 */
	public shouldBeAbove(threshold: number): DistanceCondition {
		return new DistanceCondition(
			this.tsConfigFilePath,
			this.metric,
			threshold,
			'above',
			this.targetFile,
			this.targetFolder
		);
	}

	/**
	 * Metric should be below the specified threshold (<)
	 */
	public shouldBeBelow(threshold: number): DistanceCondition {
		return new DistanceCondition(
			this.tsConfigFilePath,
			this.metric,
			threshold,
			'below',
			this.targetFile,
			this.targetFolder
		);
	}

	/**
	 * Metric should be equal to the specified threshold (=)
	 */
	public shouldEqual(threshold: number): DistanceCondition {
		return new DistanceCondition(
			this.tsConfigFilePath,
			this.metric,
			threshold,
			'equal',
			this.targetFile,
			this.targetFolder
		);
	}

	/**
	 * Metric should be at least the specified threshold (>=)
	 */
	public shouldBeAboveOrEqual(threshold: number): DistanceCondition {
		return new DistanceCondition(
			this.tsConfigFilePath,
			this.metric,
			threshold,
			'above-equal',
			this.targetFile,
			this.targetFolder
		);
	}

	/**
	 * Metric should be at most the specified threshold (<=)
	 */
	public shouldBeBelowOrEqual(threshold: number): DistanceCondition {
		return new DistanceCondition(
			this.tsConfigFilePath,
			this.metric,
			threshold,
			'below-equal',
			this.targetFile,
			this.targetFolder
		);
	}
}

/**
 * Final condition class implementing Checkable for distance metrics evaluation
 */
export class DistanceCondition extends ArchRule implements Checkable {
	constructor(
		readonly tsConfigFilePath: string | undefined,
		readonly metric: DistanceMetric,
		readonly threshold: number,
		readonly comparison: MetricComparison,
		readonly targetFile?: string,
		readonly targetFolder?: string
	) {
		super();
	}

	protected describeRule(): string {
		return `${describeDistanceSelection(this.targetFile, this.targetFolder)} should have ${this.metric.name} ${describeThreshold(this.comparison, this.threshold)}`;
	}

	/**
	 * Check if files violate the distance metric condition
	 */
	public async check(options?: CheckOptions): Promise<Violation[]> {
		const ruleName = `${this.metric.name} distance metric check (${this.comparison} ${this.threshold})`;

		sharedLogger.startCheck(ruleName, options?.logging);
		sharedLogger.logProgress(
			'Analyzing project for enhanced class information',
			options?.logging
		);

		// Analyze the project
		const analysisResults = await extractEnhancedClassInfo(
			this.tsConfigFilePath,
			process.cwd(),
			options
		);
		sharedLogger.logProgress(
			`Analyzed ${analysisResults.length} files from project`,
			options?.logging
		);

		// Filter results if needed
		let filteredResults = analysisResults;
		const filterArr = [];
		if (this.targetFile) {
			filterArr.push(this.targetFile);
			filteredResults = analysisResults.filter((result) =>
				result.filePath.includes(this.targetFile!)
			);
			sharedLogger.logProgress(
				`Filtered to target file: ${this.targetFile}, ${filteredResults.length} results remaining`,
				options?.logging
			);
		} else if (this.targetFolder) {
			filterArr.push(this.targetFolder);
			filteredResults = analysisResults.filter((result) =>
				result.filePath.includes(this.targetFolder!)
			);
			sharedLogger.logProgress(
				`Filtered to target folder: ${this.targetFolder}, ${filteredResults.length} results remaining`,
				options?.logging
			);
		}

		// Check for empty test condition, after filtering: a folder or file name with
		// a typo selects nothing
		if (filteredResults.length === 0 && !options?.allowEmptyTests) {
			const emptyViolation = new EmptyTestViolation(
				filterArr,
				undefined,
				false,
				'filesWithTypes'
			);
			emptyViolation.hint = globTargetHint(this.targetFile, this.targetFolder);
			sharedLogger.logViolation(emptyViolation.message, options?.logging);
			sharedLogger.endCheck(ruleName, 1, options?.logging);
			return [emptyViolation];
		}

		// Calculate metrics for each file and check threshold
		sharedLogger.logProgress(
			'Calculating distance metrics and checking thresholds',
			options?.logging
		);
		const violations: Violation[] = [];

		for (const result of filteredResults) {
			const metricValue = this.metric.calculateForFile(result);
			sharedLogger.logMetric(
				this.metric.name,
				metricValue,
				this.threshold,
				options?.logging
			);

			let isViolation = false;

			switch (this.comparison) {
				case 'above':
					isViolation = !(metricValue > this.threshold);
					break;
				case 'below':
					isViolation = !(metricValue < this.threshold);
					break;
				case 'equal':
					isViolation = !(metricValue === this.threshold);
					break;
				case 'above-equal':
					isViolation = !(metricValue >= this.threshold);
					break;
				case 'below-equal':
					isViolation = !(metricValue <= this.threshold);
					break;
			}

			if (isViolation) {
				const violation = new DistanceViolation(
					result.filePath,
					this.metric.name,
					metricValue,
					this.threshold,
					this.comparison,
					`File ${result.filePath} has a ${this.metric.name} value of ${metricValue.toFixed(2)}, which violates the specified threshold of ${this.threshold} (expected is ${this.comparison})`
				);
				violations.push(violation);
				sharedLogger.logViolation(violation.message, options?.logging);
			}
		}

		sharedLogger.endCheck(ruleName, violations.length, options?.logging);
		return violations;
	}
}

/**
 * Condition for checking if components are in architectural zones
 */
export class ZoneCondition extends ArchRule implements Checkable {
	constructor(
		readonly tsConfigFilePath: string | undefined,
		readonly zoneType: 'zone-of-pain' | 'zone-of-uselessness',
		readonly targetFile?: string,
		readonly targetFolder?: string
	) {
		super();
	}

	protected describeRule(): string {
		return `${describeDistanceSelection(this.targetFile, this.targetFolder)} should not be in the ${this.zoneType.replace(/-/g, ' ')}`;
	}

	/**
	 * Check if files are in the specified architectural zone
	 */
	public async check(options?: CheckOptions): Promise<Violation[]> {
		const ruleName = `${this.zoneType.replace(/-/g, ' ')} zone check`;

		sharedLogger.startCheck(ruleName, options?.logging);
		sharedLogger.logProgress(
			'Analyzing project for enhanced class information',
			options?.logging
		);

		// Analyze the project
		const analysisResults = await extractEnhancedClassInfo(
			this.tsConfigFilePath,
			process.cwd(),
			options
		);
		sharedLogger.logProgress(
			`Analyzed ${analysisResults.length} files from project`,
			options?.logging
		);

		// Filter results if needed
		let filteredResults = analysisResults;
		const filterArr = [];
		if (this.targetFile) {
			filterArr.push(this.targetFile);
			filteredResults = analysisResults.filter((result) =>
				result.filePath.includes(this.targetFile!)
			);
			sharedLogger.logProgress(
				`Filtered to target file: ${this.targetFile}, ${filteredResults.length} results remaining`,
				options?.logging
			);
		} else if (this.targetFolder) {
			filterArr.push(this.targetFolder);
			filteredResults = analysisResults.filter((result) =>
				result.filePath.includes(this.targetFolder!)
			);
			sharedLogger.logProgress(
				`Filtered to target folder: ${this.targetFolder}, ${filteredResults.length} results remaining`,
				options?.logging
			);
		}

		// Check for empty test condition, after filtering: a folder or file name with
		// a typo selects nothing
		if (filteredResults.length === 0 && !options?.allowEmptyTests) {
			const emptyViolation = new EmptyTestViolation(
				filterArr,
				undefined,
				false,
				'filesWithTypes'
			);
			emptyViolation.hint = globTargetHint(this.targetFile, this.targetFolder);
			sharedLogger.logViolation(emptyViolation.message, options?.logging);
			sharedLogger.endCheck(ruleName, 1, options?.logging);
			return [emptyViolation];
		}

		sharedLogger.logProgress(
			'Calculating abstractness and instability metrics for zone analysis',
			options?.logging
		);
		const abstractness = new Abstractness();
		const instability = new Instability();
		const violations: Violation[] = [];

		for (const result of filteredResults) {
			const abstractnessValue = abstractness.calculateForFile(result);
			const instabilityValue = instability.calculateForFile(result);
			sharedLogger.logMetric(
				`abstractness (${result.filePath})`,
				abstractnessValue,
				undefined,
				options?.logging
			);
			sharedLogger.logMetric(
				`instability (${result.filePath})`,
				instabilityValue,
				undefined,
				options?.logging
			);

			let isViolation = false;

			if (this.zoneType === 'zone-of-pain') {
				// Zone of Pain: concrete (low abstractness) but stable (low instability)
				isViolation = abstractnessValue < 0.3 && instabilityValue < 0.3;
			} else {
				// Zone of Uselessness: abstract (high abstractness) but unstable (high instability)
				isViolation = abstractnessValue > 0.7 && instabilityValue > 0.7;
			}

			if (isViolation) {
				const violation = new ZoneViolation(
					result.filePath,
					this.zoneType,
					abstractnessValue,
					instabilityValue,
					`File ${result.filePath} is in the ${this.zoneType.replace(/-/g, ' ')} (A=${abstractnessValue.toFixed(2)}, I=${instabilityValue.toFixed(2)})`
				);
				violations.push(violation);
				sharedLogger.logViolation(violation.message, options?.logging);
			}
		}

		sharedLogger.endCheck(ruleName, violations.length, options?.logging);
		return violations;
	}
}

/**
 * The files a distance or zone rule checks, as a phrase. Like the check itself, it
 * names only the target file or folder (a substring of the path); the filters of
 * `metrics()` apply to `summary()` and `exportAsHTML()`, not to these rules.
 */
function describeDistanceSelection(targetFile?: string, targetFolder?: string): string {
	if (targetFile) {
		return `file '${targetFile}'`;
	}
	if (targetFolder) {
		return `files in folder '${targetFolder}'`;
	}
	return 'files';
}

/**
 * Advice for an empty distance or zone rule whose target is a glob: the rule matches its
 * target file or folder as a part of the path, so a glob selects no file.
 */
function globTargetHint(targetFile?: string, targetFolder?: string): string | undefined {
	const target = targetFile || targetFolder;
	if (!target || !/[*?]/.test(target)) {
		return undefined;
	}
	const segments = target.split('/');
	const firstGlob = segments.findIndex((segment) => /[*?]/.test(segment));
	const plain = segments.slice(0, firstGlob).join('/');
	return `distance().${targetFile ? 'forFile' : 'inFolder'}() matches a part of the file path, not a glob, so '${target}' selects no file: ${plain ? `write '${plain}' instead` : 'write it without wildcards'}.`;
}

function matchesDistanceFilters(
	result: FileAnalysisResult,
	filters: Filter[],
	targetFile?: string,
	targetFolder?: string
): boolean {
	const relativeFilePath = path.relative(process.cwd(), result.filePath);
	const targetFilters = [
		...(targetFile ? [RegexFactory.fileNameMatcher(targetFile)] : []),
		...(targetFolder ? [RegexFactory.folderMatcher(targetFolder)] : []),
	];
	const allFilters = [...filters, ...targetFilters];
	const classFilters = allFilters.filter(
		(filter) => filter.options.target === 'classname'
	);
	const fileFilters = allFilters.filter(
		(filter) => filter.options.target !== 'classname'
	);
	const matchesClassFilters =
		classFilters.length === 0 ||
		result.classes.some((classInfo) =>
			classFilters.every((filter) =>
				matchesPatternClassInfo(
					{ ...classInfo, filePath: relativeFilePath },
					filter
				)
			)
		);

	return (
		matchesClassFilters &&
		fileFilters.every(
			(filter) =>
				matchesPattern(relativeFilePath, filter) ||
				matchesPattern(result.filePath, filter)
		)
	);
}
