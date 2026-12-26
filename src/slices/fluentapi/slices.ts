import { generateRule } from '../uml';
import {
	extractGraph,
	extractNxGraph,
	extractNxProjectNames,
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
import { EmptyTestViolation, Violation } from '../../common/assertion';
import {
	identity,
	sliceByPattern,
	sliceOfFile,
	slicePatternToRegExp,
} from '../projection';
import { MapFunction, projectEdges } from '../../common/projection';
import { sharedLogger } from '../../common/util';

export const projectSlices = (filename?: string): SliceConditionBuilder => {
	const graphProvider = (options?: CheckOptions) => extractGraph(filename, options);
	return new SliceConditionBuilder(graphProvider, () => projectRootOf(filename));
};

export class SliceConditionBuilder {
	mapFunction: MapFunction = identity();
	/** The slice of a node of the graph, or undefined when it is in no slice. */
	sliceOf: (node: string) => string | undefined = (node) => node;
	/** The pattern given to definedBy(), as written. */
	slicePattern?: string;

	/**
	 * @param graphProvider extracts the graph the slices are cut from
	 * @param projectRoot the folder that the file paths in the graph are relative to,
	 * if they are file paths
	 * @param nodeProvider lists nodes that may have no edge in the graph, such as Nx
	 * projects without dependencies
	 */
	constructor(
		readonly graphProvider: GraphProvider,
		readonly projectRoot: () => string | undefined = () => undefined,
		readonly nodeProvider: NodeProvider = () => Promise.resolve([])
	) {}

	public definedBy = (pattern: string): SliceConditionBuilder => {
		this.mapFunction = sliceByPattern(pattern);
		this.sliceOf = sliceOfFile(pattern);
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
		const empty = await emptySlices(
			this.sliceConditionBuilder,
			graph,
			this.forbiddenEdges.flatMap((edge) => [edge.source, edge.target]),
			options
		);
		if (empty.noSlices) {
			return empty.violations;
		}
		const mapped = projectEdges(graph, this.sliceConditionBuilder.mapFunction);
		return [...empty.violations, ...gatherViolations(mapped, this.forbiddenEdges)];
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

		// Every dependency between slices has to be in the diagram, so a component
		// without files hides nothing. Ignoring unknown nodes, the components also
		// select the slices to check, so each one has to be a slice.
		const empty = await emptySlices(
			this.positiveConditionBuilder.sliceConditionBuilder,
			filtered,
			this.positiveConditionBuilder.ignoreUnknownNodes ? containedNodes : [],
			options
		);
		if (empty.noSlices) {
			return empty.violations;
		}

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

		return [
			...empty.violations,
			...gatherPositiveViolations(
				mapped,
				rules,
				containedNodes,
				this.positiveConditionBuilder.ignoreUnknownNodes
			),
		];
	}
}

type GraphProvider = (options?: CheckOptions) => Promise<Graph>;
type NodeProvider = (options?: CheckOptions) => Promise<string[]>;

/**
 * Empty-test protection of slice rules: a slice pattern that puts no file into a
 * slice, and a slice name that no file is in, select nothing to check. A typo in
 * either would otherwise let the rule pass.
 *
 * @param names the slices the rule names, in containDependency() or a diagram
 * @returns the empty tests, and whether there are no slices at all, in which case
 * nothing else is worth checking
 */
const emptySlices = async (
	builder: SliceConditionBuilder,
	graph: Graph,
	names: string[],
	options?: CheckOptions
): Promise<{ violations: EmptyTestViolation[]; noSlices: boolean }> => {
	if (options?.allowEmptyTests) {
		return { violations: [], noSlices: false };
	}

	// Every file of a project has an edge to itself in the graph, so the files without
	// dependencies are found too. Externals are no slices when a pattern cuts them.
	const nodes = new Set<string>(await builder.nodeProvider(options));
	for (const edge of graph) {
		if (edge.external && builder.slicePattern !== undefined) {
			continue;
		}
		nodes.add(edge.source);
		nodes.add(edge.target);
	}
	const slices = new Set<string>();
	for (const node of nodes) {
		const slice = builder.sliceOf(node);
		if (slice !== undefined) {
			slices.add(slice);
		}
	}

	if (slices.size === 0) {
		const violation =
			builder.slicePattern !== undefined
				? new EmptyTestViolation([builder.slicePattern])
				: new EmptyTestViolation([], undefined, false, 'slices');
		return { violations: [violation], noSlices: true };
	}

	const unknown = [...new Set(names)].filter((name) => !slices.has(name));
	if (unknown.length === 0) {
		return { violations: [], noSlices: false };
	}
	return {
		violations: [
			new EmptyTestViolation(
				unknown,
				undefined,
				false,
				'slices',
				[...slices].sort()
			),
		],
		noSlices: false,
	};
};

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
	const nodeProvider = () => Promise.resolve(extractNxProjectNames(rootFolder));
	return new SliceConditionBuilder(graphProvider, () => undefined, nodeProvider);
};
