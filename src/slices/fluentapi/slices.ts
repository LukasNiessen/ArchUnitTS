import { generateRule } from '../uml';
import {
	extractGraph,
	extractNxGraph,
	Graph,
	projectRootOf,
} from '../../common/extraction';
import * as fs from 'fs';
import * as path from 'path';
import { TechnicalError } from '../../common/error';
import {
	ArchRule,
	Checkable,
	CheckOptions,
	CompiledPattern,
} from '../../common/fluentapi';
import { gatherPositiveViolations, gatherViolations, Rule } from '../assertion';
import { Violation } from '../../common/assertion';
import { identity, sliceByPattern, slicePatternToRegExp } from '../projection';
import { MapFunction, projectEdges } from '../../common/projection';
import { sharedLogger } from '../../common/util';

export const projectSlices = (filename?: string): SliceConditionBuilder => {
	const graphProvider = (options?: CheckOptions) => extractGraph(filename, options);
	return new SliceConditionBuilder(graphProvider, () => projectRootOf(filename));
};

export class SliceConditionBuilder {
	mapFunction: MapFunction = identity();
	/** The pattern given to definedBy(), as written. */
	slicePattern?: string;

	/**
	 * @param graphProvider extracts the graph the slices are cut from
	 * @param projectRoot the folder that the file paths in the graph are relative to,
	 * if they are file paths
	 */
	constructor(
		readonly graphProvider: GraphProvider,
		readonly projectRoot: () => string | undefined = () => undefined
	) {}

	public definedBy = (pattern: string): SliceConditionBuilder => {
		this.mapFunction = sliceByPattern(pattern);
		this.slicePattern = pattern;
		return this;
	};

	public should = (): PositiveConditionBuilder => {
		return new PositiveConditionBuilder(this);
	};

	public shouldNot = (): NegativeSliceCondition => {
		return new NegativeSliceCondition(this, []);
	};
}

export class NegativeSliceCondition extends ArchRule implements Checkable {
	constructor(
		readonly sliceConditionBuilder: SliceConditionBuilder,
		private readonly forbiddenEdges: Rule[]
	) {
		super();
	}

	public containDependency = (from: string, to: string): NegativeSliceCondition => {
		return this.keepReason(
			new NegativeSliceCondition(this.sliceConditionBuilder, [
				...this.forbiddenEdges,
				{ source: from, target: to },
			])
		);
	};

	protected describeRule(): string {
		const dependencies = this.forbiddenEdges
			.map((edge) => `from '${edge.source}' to '${edge.target}'`)
			.join(' or ');
		return `${describeSlices(this.sliceConditionBuilder)} should not contain a dependency ${dependencies}`;
	}

	protected compiledPatterns(): CompiledPattern[] {
		return compiledSlicePattern(this.sliceConditionBuilder);
	}

	protected projectRoot(): string | undefined {
		return this.sliceConditionBuilder.projectRoot();
	}

	public check = async (options?: CheckOptions): Promise<Violation[]> => {
		const graph = await this.sliceConditionBuilder.graphProvider(options);
		const mapped = projectEdges(graph, this.sliceConditionBuilder.mapFunction);
		return gatherViolations(mapped, this.forbiddenEdges);
	};
}

export class PositiveConditionBuilder {
	ignoreUnknownNodes = false;
	ignoreExternals = false;

	constructor(readonly sliceConditionBuilder: SliceConditionBuilder) {}

	public adhereToDiagram(diagram: string): PositiveSliceCondition {
		return new PositiveSliceCondition(this, { diagram });
	}

	public adhereToDiagramInFile(filename: string): PositiveSliceCondition {
		return new PositiveSliceCondition(this, { filename });
	}

	public ignoringUnknownNodes(): PositiveConditionBuilder {
		this.ignoreUnknownNodes = true;
		return this;
	}

	public ignoringExternalDependencies() {
		this.ignoreExternals = true;
		return this;
	}
}

export class PositiveSliceCondition extends ArchRule implements Checkable {
	constructor(
		readonly positiveConditionBuilder: PositiveConditionBuilder,
		readonly diagram: { filename?: string; diagram?: string }
	) {
		super();
	}

	protected describeRule(): string {
		const builder = this.positiveConditionBuilder;
		const diagram =
			this.diagram.filename !== undefined
				? `diagram '${displayPath(this.diagram.filename)}'`
				: 'the given diagram';
		const ignoring = [
			...(builder.ignoreUnknownNodes ? ['unknown nodes'] : []),
			...(builder.ignoreExternals ? ['external dependencies'] : []),
		];
		const suffix = ignoring.length > 0 ? `, ignoring ${ignoring.join(' and ')}` : '';
		return `${describeSlices(builder.sliceConditionBuilder)} should adhere to ${diagram}${suffix}`;
	}

	protected compiledPatterns(): CompiledPattern[] {
		return compiledSlicePattern(this.positiveConditionBuilder.sliceConditionBuilder);
	}

	protected projectRoot(): string | undefined {
		return this.positiveConditionBuilder.sliceConditionBuilder.projectRoot();
	}

	public async check(options?: CheckOptions): Promise<Violation[]> {
		const graph =
			await this.positiveConditionBuilder.sliceConditionBuilder.graphProvider(
				options
			);
		const filtered = this.positiveConditionBuilder.ignoreExternals
			? graph.filter((edge) => !edge.external)
			: graph;

		let diagram = this.diagram.diagram;
		const filename = this.diagram.filename;

		if (diagram === undefined) {
			if (filename !== undefined) {
				diagram = fs.readFileSync(filename).toString();
			} else {
				throw new TechnicalError('No diagram provided');
			}
		}
		const { rules, containedNodes } = generateRule(diagram);

		const mapped = projectEdges(
			filtered,
			this.positiveConditionBuilder.sliceConditionBuilder.mapFunction
		);

		mapped.forEach((edge) =>
			sharedLogger.info(
				options?.logging,
				`Found edge: From ${edge.sourceLabel} to ${edge.targetLabel}`
			)
		);

		return gatherPositiveViolations(
			mapped,
			rules,
			containedNodes,
			this.positiveConditionBuilder.ignoreUnknownNodes
		);
	}
}

type GraphProvider = (options?: CheckOptions) => Promise<Graph>;

const describeSlices = (builder: SliceConditionBuilder): string =>
	builder.slicePattern !== undefined
		? `slices defined by '${builder.slicePattern}'`
		: 'slices';

const compiledSlicePattern = (builder: SliceConditionBuilder): CompiledPattern[] =>
	builder.slicePattern !== undefined
		? [
				{
					pattern: builder.slicePattern,
					regExp: slicePatternToRegExp(builder.slicePattern),
				},
			]
		: [];

/** A path relative to the working directory when it lies inside it. */
const displayPath = (file: string): string => {
	const relative = path.relative(process.cwd(), file);
	return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative)
		? relative.split(path.sep).join('/')
		: file;
};

export const nxProjectSlices = (rootFolder?: string): SliceConditionBuilder => {
	const graphProvider = () => Promise.resolve(extractNxGraph(rootFolder));
	return new SliceConditionBuilder(graphProvider);
};
