import path from 'path';
import {
	Violation,
	EmptyTestViolation,
	describeEmptySelection,
	writtenEmptySelection,
} from '../../common/assertion';
import { Edge } from '../../common/extraction/graph';
import { ProjectedEdge } from '../../common/projection';
import { ImportKind } from '../../common/util/import-kinds';
import {
	ViolatingNode,
	ViolatingCycle,
	ViolatingFileDependency,
	ViolatingTransitiveDependency,
	ViolatingExternalModuleDependency,
	CustomFileViolation,
} from '../../files/assertion';
import { ViolatingEdge } from '../../slices/assertion';
import { MetricViolation } from '../../metrics/assertion';
import { FileCountViolation } from '../../metrics/fluentapi/metrics/count-metrics';
import { CustomMetricViolation } from '../../metrics/fluentapi/metrics/metrics-things';
import {
	DistanceViolation,
	ZoneViolation,
} from '../../metrics/fluentapi/metrics/distance-metrics';
import { TestViolation } from './result-factory';
import { ColorUtils } from './color-utils';

/**
 * Turns violations into the lines of a failure message. Each violation starts with
 * where it is (`path:line:col` when known), so people and tools can jump to it.
 * What the rule demands is said once, in the header the ResultFactory writes.
 */
export class ViolationFactory {
	/**
	 * @param violation a violation returned by `check()`
	 * @param projectRoot the folder that the violation's relative file paths start from
	 * (the folder of the tsconfig), if not the working directory. Paths are shown
	 * relative to the working directory, so that they can be opened from there.
	 */
	public static from(violation: Violation, projectRoot?: string): TestViolation {
		return {
			message: this.describe(violation, projectRoot),
			details: violation,
		};
	}

	private static describe(violation: Violation, projectRoot?: string): string {
		if (violation === null || violation === undefined) {
			return `A violation without details (${String(violation)})`;
		}
		const inProject = (file: string): string => fromProject(file, projectRoot);
		if (violation instanceof EmptyTestViolation) {
			return this.emptyTest(violation);
		}
		if (violation instanceof ViolatingFileDependency) {
			return this.projectedEdges([violation.dependency], inProject);
		}
		if (violation instanceof ViolatingCycle) {
			return this.projectedEdges(violation.cycle, inProject);
		}
		if (violation instanceof ViolatingTransitiveDependency) {
			return this.chain(violation.chain, inProject);
		}
		if (violation instanceof ViolatingExternalModuleDependency) {
			return this.externalModule(violation, inProject);
		}
		if (violation instanceof ViolatingEdge) {
			const edge = violation.projectedEdge;
			const header = `${edge.sourceLabel} ${ColorUtils.gray('→')} ${edge.targetLabel}`;
			return [
				header,
				...edge.cumulatedEdges.map((cumulated) =>
					this.edge(cumulated, inProject)
				),
			].join('\n');
		}
		if (violation instanceof ViolatingNode) {
			return ColorUtils.blue(inProject(violation.projectedNode.label));
		}
		if (violation instanceof CustomFileViolation) {
			return ColorUtils.blue(inProject(violation.fileInfo.path));
		}
		if (violation instanceof MetricViolation) {
			return this.measured(
				violation.filePath,
				`class '${violation.className}', ${violation.metricName} = ${formatNumber(violation.metricValue)}`
			);
		}
		if (violation instanceof CustomMetricViolation) {
			return this.measured(
				violation.filePath,
				`class '${violation.className}', ${violation.metricName} = ${formatNumber(violation.metricValue)}`
			);
		}
		if (violation instanceof FileCountViolation) {
			return this.measured(
				violation.filePath,
				`${violation.metricName} = ${formatNumber(violation.metricValue)}`
			);
		}
		if (violation instanceof DistanceViolation) {
			return this.measured(
				violation.filePath,
				`${violation.metric} = ${formatNumber(violation.metricValue)}`
			);
		}
		if (violation instanceof ZoneViolation) {
			return this.measured(
				violation.filePath,
				`Abstractness = ${formatNumber(violation.abstractness)}, Instability = ${formatNumber(violation.instability)}`
			);
		}
		return this.unknown(violation);
	}

	private static emptyTest(violation: EmptyTestViolation): string {
		const { singular, plural, role } = describeEmptySelection(violation.selection);
		const checked =
			violation.selection === 'slices'
				? `the rule checks nothing for ${violation.filters.length === 1 ? 'it' : 'them'}`
				: 'it checks nothing';
		const first =
			violation.filters.length > 0
				? `Empty test: no ${singular} matches ${writtenEmptySelection(violation.filters, violation.selection)} (${role}), so ${checked}.`
				: `Empty test: this rule found no ${plural} to check, so it checks nothing.`;
		return [
			ColorUtils.yellow(first),
			...(violation.available !== undefined && violation.available.length > 0
				? [`The ${plural} are ${listed(violation.available)}.`]
				: []),
			`This check is deliberate: a rule that selects no ${plural} always passes and protects nothing.`,
			violation.hint ??
				`Usually the pattern has a typo, or the ${plural} were moved or renamed.`,
			'If the selection is meant to be empty, or you have another clear reason, you can turn this check off with { allowEmptyTests: true }.',
		].join('\n');
	}

	/**
	 * One line per import behind the given dependencies.
	 */
	private static projectedEdges(
		edges: ProjectedEdge[],
		inProject: (file: string) => string
	): string {
		return edges
			.flatMap((edge) =>
				edge.cumulatedEdges.length > 0
					? edge.cumulatedEdges.map((cumulated) =>
							this.edge(cumulated, inProject)
						)
					: [
							`${ColorUtils.blue(inProject(edge.sourceLabel))} ${ColorUtils.gray('→')} ${ColorUtils.blue(inProject(edge.targetLabel))}`,
						]
			)
			.join('\n');
	}

	/**
	 * One line per step of a chain. A step with several imports shows its first import,
	 * with the others indented under it, so that they do not look like more steps and
	 * the violation still starts with `path:line:col`.
	 */
	private static chain(
		steps: ProjectedEdge[],
		inProject: (file: string) => string
	): string {
		return steps
			.flatMap((step) => {
				const [first, ...others] = step.cumulatedEdges;
				return first !== undefined && others.length > 0
					? [
							this.edge(first, inProject),
							...others.map((edge) => `  ${this.edge(edge, inProject)}`),
						]
					: [this.projectedEdges([step], inProject)];
			})
			.join('\n');
	}

	private static edge(edge: Edge, inProject: (file: string) => string): string {
		const sourceFile = ColorUtils.blue(inProject(edge.source));
		const source =
			edge.line !== undefined
				? `${sourceFile}${ColorUtils.gray(`:${edge.line}:${edge.column ?? 1}`)}`
				: sourceFile;
		const reference =
			edge.specifier !== undefined
				? `   ${ColorUtils.dim(referenceAsWritten(edge.specifier, edge.importKinds ?? []))}`
				: '';
		return `${source} ${ColorUtils.gray('→')} ${ColorUtils.blue(inProject(edge.target))}${reference}`;
	}

	/**
	 * Where a file uses an external module: the module by name, not the file it
	 * resolves to, e.g. `src/ui/orders.ts:3:1 → kysely   import 'kysely'`. Then why the
	 * file may not use it, unless the rule forbids the module by name: the package.json
	 * that does not allow it, or that it is not in the allowed list.
	 */
	private static externalModule(
		violation: ViolatingExternalModuleDependency,
		inProject: (file: string) => string
	): string {
		const { reference } = violation;
		const source = `${ColorUtils.blue(inProject(reference.source))}${ColorUtils.gray(`:${reference.line}:${reference.column}`)}`;
		const line = `${source} ${ColorUtils.gray('→')} ${ColorUtils.blue(reference.module)}   ${ColorUtils.dim(referenceAsWritten(reference.specifier, reference.importKinds))}`;
		const packageJson = ColorUtils.blue(
			violation.packageJson !== undefined
				? inProject(violation.packageJson)
				: 'package.json'
		);
		switch (violation.kind) {
			case 'devDependencies':
				return `${line}   only a devDependency in ${packageJson}`;
			case 'undeclared':
				return `${line}   not listed in ${packageJson}`;
			default:
				return violation.isNegated ? line : `${line}   not in the allowed list`;
		}
	}

	private static measured(filePath: string, measurement: string): string {
		return `${ColorUtils.blue(displayPath(filePath))}   ${measurement}`;
	}

	/**
	 * Violations of custom checkables: their own message, or their fields. Never throws,
	 * so that describing a violation cannot hide it.
	 */
	private static unknown(violation: Violation): string {
		try {
			const message = (violation as { message?: unknown }).message;
			if (typeof message === 'string' && message.trim().length > 0) {
				return message;
			}
			const ownToString = (violation as { toString?: () => string }).toString;
			if (
				typeof ownToString === 'function' &&
				ownToString !== Object.prototype.toString
			) {
				return String(violation);
			}
			const kind = violation?.constructor?.name;
			const fields = safeJson(violation);
			return kind && kind !== 'Object' ? `${kind} ${fields}` : fields;
		} catch {
			return 'Unknown Violation found';
		}
	}
}

/** At most this many names are listed in a message, so it stays short. */
const LISTED_NAMES = 10;

/** Names for a message, e.g. `'a', 'b' and 3 more`. */
const listed = (names: readonly string[]): string => {
	const shown = names.slice(0, LISTED_NAMES).map((name) => `'${name}'`);
	const more = names.length - shown.length;
	return more > 0 ? `${shown.join(', ')} and ${more} more` : shown.join(', ');
};

/**
 * How a file refers to another one, e.g. `import '../db/db'` or `import('./a')`.
 */
const referenceAsWritten = (specifier: string, kinds: ImportKind[]): string => {
	const quoted = `'${specifier}'`;
	const typeOnly = kinds.includes(ImportKind.TYPE) && !kinds.includes(ImportKind.VALUE);
	if (kinds.includes(ImportKind.REQUIRE)) {
		return `require(${quoted})`;
	}
	if (kinds.includes(ImportKind.DYNAMIC)) {
		return `import(${quoted})`;
	}
	if (kinds.includes(ImportKind.RE_EXPORT)) {
		return `export ${typeOnly ? 'type ' : ''}from ${quoted}`;
	}
	return `import ${typeOnly ? 'type ' : ''}${quoted}`;
};

/** A path of the project (relative to `projectRoot`) as the working directory sees it. */
const fromProject = (filePath: string, projectRoot?: string): string =>
	displayPath(
		projectRoot !== undefined && !path.isAbsolute(filePath)
			? path.resolve(projectRoot, filePath)
			: filePath
	);

/** A path relative to the working directory when it lies inside it. */
const displayPath = (filePath: string): string => {
	if (!path.isAbsolute(filePath)) {
		return filePath;
	}
	const relative = path.relative(process.cwd(), filePath);
	return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative)
		? relative.split(path.sep).join('/')
		: filePath;
};

const formatNumber = (value: number): string =>
	Number.isInteger(value) ? String(value) : String(Math.round(value * 1000) / 1000);

const safeJson = (value: unknown): string => {
	try {
		return JSON.stringify(value) ?? String(value);
	} catch {
		return String(value);
	}
};
