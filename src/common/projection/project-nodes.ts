import { Edge } from '../extraction/graph';

export type ProjectedNode = {
	label: string;
	incoming: Edge[];
	outgoing: Edge[];
};

export interface ProjectionOptions {
	includeExternals?: boolean;
}

/**
 * One node per file in the graph, with its incoming and outgoing edges in graph order.
 * Nodes come in the order files first appear as an edge target, then the files that only
 * appear as a source.
 */
export const projectToNodes = (
	graph: Edge[],
	options: ProjectionOptions = {}
): ProjectedNode[] => {
	const filteredGraph = options.includeExternals
		? graph
		: graph.filter((e) => !e.external);

	// Indexed by label: filtering the whole graph for every file made this quadratic
	// (about 4 billion comparisons for the 12,000 files of vscode).
	const nodes = new Map<string, ProjectedNode>();
	const addNode = (label: string): void => {
		if (!nodes.has(label)) {
			nodes.set(label, { label, incoming: [], outgoing: [] });
		}
	};
	for (const edge of filteredGraph) {
		addNode(edge.target);
	}
	for (const edge of filteredGraph) {
		addNode(edge.source);
	}

	for (const edge of filteredGraph) {
		(nodes.get(edge.target) as ProjectedNode).incoming.push(edge);
		(nodes.get(edge.source) as ProjectedNode).outgoing.push(edge);
	}

	return Array.from(nodes.values());
};
