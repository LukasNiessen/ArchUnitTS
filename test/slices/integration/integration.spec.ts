import fs from 'fs';
import os from 'os';
import path from 'path';
import { parse } from 'plantuml-parser';
import { extractGraph, extractNxGraph, Graph, projectEdges } from '../../../src/common';
import { EmptyTestViolation } from '../../../src/common/assertion';
import {
	ViolatingEdge,
	gatherPositiveViolations,
	nxProjectSlices,
	projectSlices,
	sliceByFileSuffix,
	sliceByPattern,
	exportDiagram,
} from '../../../src/slices';

describe('Integration test', () => {
	afterEach(() => {
		jest.restoreAllMocks();
	});
	it('finds simple violations', async () => {
		const violations = await projectSlices(
			__dirname + '/samples/foldersample/tsconfig.json'
		)
			.definedBy('src/(**)/')
			.shouldNot()
			.containDependency('services', 'controllers')
			.check();

		expect(violations).toHaveLength(1);
		expect(violations[0]).toMatchObject({
			projectedEdge: {
				sourceLabel: 'services',
				targetLabel: 'controllers',
				cumulatedEdges: [
					{
						source: 'src/services/util/Service.ts',
						target: 'src/controllers/Controller.ts',
						external: false,
						importKinds: expect.any(Array),
					},
				],
			},
			rule: { source: 'services', target: 'controllers' },
			isNegated: false,
		});
	});

	it('reports inner dependencies', async () => {
		const graph = await extractGraph(
			__dirname + '/samples/innerdependencies/tsconfig.json'
		);

		const mapFunction = sliceByPattern('src/facades/(**)/');

		const sliced = projectEdges(graph, mapFunction);

		expect(gatherPositiveViolations(sliced, [], ['another', 'one'], false)).toEqual([
			{
				projectedEdge: {
					cumulatedEdges: [
						{
							external: false,
							importKinds: expect.any(Array),
							source: 'src/facades/another/another-facade.ts',
							target: 'src/facades/one/one-facade.ts',
							specifier: '../one/one-facade',
							line: 1,
							column: 1,
						},
					],
					sourceLabel: 'another',
					targetLabel: 'one',
				},
				rule: null,
				isNegated: false,
			},
		]);
	});

	it('finds not adherent parts', async () => {
		const diagram = `
@startuml
  component [controllers]
  component [services]
  [controllers] --> [services]
@enduml
        `;
		const violations = await projectSlices(
			__dirname + '/samples/foldersample/tsconfig.json'
		)
			.definedBy('src/(**)/')
			.should()
			.adhereToDiagram(diagram)
			.check();

		expect(violations).toHaveLength(1);
		expect(violations[0]).toMatchObject({
			rule: null,
			isNegated: false,
			projectedEdge: {
				sourceLabel: 'services',
				targetLabel: 'controllers',
				cumulatedEdges: [
					{
						source: 'src/services/util/Service.ts',
						target: 'src/controllers/Controller.ts',
						external: false,
						importKinds: [],
					},
				],
			},
		});
	});

	it('reads uml from file', async () => {
		const exampleLocation = path.resolve(__dirname, 'samples', 'foldersample');
		const exampleConfig = path.resolve(exampleLocation, 'tsconfig.json');
		const exampleUml = path.resolve(exampleLocation, 'architecture.puml');

		const violations = await projectSlices(exampleConfig)
			.definedBy('src/(**)/')
			.should()
			.adhereToDiagramInFile(exampleUml)
			.check();

		expect(violations).toHaveLength(1);
		expect(violations[0]).toMatchObject({
			rule: null,
			isNegated: false,
			projectedEdge: {
				sourceLabel: 'services',
				targetLabel: 'controllers',
				cumulatedEdges: [
					{
						source: 'src/services/util/Service.ts',
						target: 'src/controllers/Controller.ts',
						external: false,
						importKinds: [],
					},
				],
			},
		});
	});

	it('exports the architecture by suffixes', async () => {
		const graph = await extractGraph(
			__dirname + '/samples/suffixsample/tsconfig.json'
		);

		const mapFunction = sliceByFileSuffix(
			new Map([
				['controller', 'controllers'],
				['service', 'services'],
			])
		);

		const reducedGraph = projectEdges(graph, mapFunction);

		const stringDiagram = exportDiagram(reducedGraph);
		const parsedActual = parse(stringDiagram);

		const expectedDiagram = `
@startuml
  component [controllers]
  component [services]
  [controllers] --> [services]
@enduml
            `;

		const parsedExpected = parse(expectedDiagram);
		expect(parsedActual).toEqual(parsedExpected);
	});

	it('exports the architecture by folders', async () => {
		const graph = await extractGraph(
			__dirname + '/samples/foldersample/tsconfig.json'
		);
		const mapFunction = sliceByPattern('src/(**)/');

		const reducedGraph = projectEdges(graph, mapFunction);

		const stringDiagram = exportDiagram(reducedGraph);
		const parsedActual = parse(stringDiagram);

		const expectedDiagram = `
@startuml
  component [services]
  component [controllers]
  [services] --> [controllers]
  [controllers] --> [services]
@enduml
            `;

		const parsedExpected = parse(expectedDiagram);
		expect(parsedActual).toEqual(parsedExpected);
	});

	describe('slice names', () => {
		const kebabSample = path.join(
			__dirname,
			'samples',
			'kebabsample',
			'tsconfig.json'
		);

		it('a slice is named after its whole folder name, dashes included', async () => {
			const violations = await projectSlices(kebabSample)
				.definedBy('src/features/(**)/')
				.shouldNot()
				.containDependency('user-profile', 'order-history')
				.check();

			expect(violations).toHaveLength(1);
			expect(violations[0]).toMatchObject({
				rule: { source: 'user-profile', target: 'order-history' },
				projectedEdge: {
					sourceLabel: 'user-profile',
					targetLabel: 'order-history',
					cumulatedEdges: [
						expect.objectContaining({
							source: 'src/features/user-profile/profile-view.ts',
							target: 'src/features/order-history/history.ts',
						}),
					],
				},
			});
		});

		it('a diagram of independent features fails on a dependency between kebab-case folders', async () => {
			const diagram = `
@startuml
  component [user-profile]
  component [order-history]
  component [catalog]
@enduml`;

			const violations = await projectSlices(kebabSample)
				.definedBy('src/features/(**)/')
				.should()
				.adhereToDiagram(diagram)
				.check();

			expect(violations).toHaveLength(1);
			expect(violations[0]).toMatchObject({
				rule: null,
				projectedEdge: {
					sourceLabel: 'user-profile',
					targetLabel: 'order-history',
				},
			});
		});

		it('Next.js route folders and dotted folders are slices too', async () => {
			const violations = await projectSlices(kebabSample)
				.definedBy('src/routes/(**)/')
				.shouldNot()
				.containDependency('[slug]', '(shop)')
				.containDependency('api.v2', '[slug]')
				.check();

			expect(
				violations.map((violation) => {
					const { sourceLabel, targetLabel } = (violation as ViolatingEdge)
						.projectedEdge;
					return `${sourceLabel} -> ${targetLabel}`;
				})
			).toEqual(['[slug] -> (shop)', 'api.v2 -> [slug]']);
		});
	});

	describe('empty tests', () => {
		const kebabSample = path.join(
			__dirname,
			'samples',
			'kebabsample',
			'tsconfig.json'
		);
		const features = ['catalog', 'order-history', 'user-profile'];

		it('a slice pattern that puts no file into a slice fails', async () => {
			const negative = await projectSlices(kebabSample)
				.definedBy('srcc/(**)/')
				.shouldNot()
				.containDependency('user-profile', 'order-history')
				.check();
			const positive = await projectSlices(kebabSample)
				.definedBy('srcc/(**)/')
				.should()
				.adhereToDiagram('@startuml\ncomponent [user-profile]\n@enduml')
				.check();

			for (const violations of [negative, positive]) {
				expect(violations).toEqual([new EmptyTestViolation(['srcc/(**)/'])]);
			}
		});

		it('a slice name that no file is in fails and lists the slices', async () => {
			const violations = await projectSlices(kebabSample)
				.definedBy('src/features/(**)/')
				.shouldNot()
				.containDependency('user-profile', 'order-histroy')
				.check();

			expect(violations).toEqual([
				new EmptyTestViolation(
					['order-histroy'],
					undefined,
					false,
					'slices',
					features
				),
			]);
			expect((violations[0] as EmptyTestViolation).message).toBe(
				"No slice matches 'order-histroy' (the slices this rule names), so this rule checks nothing for it"
			);
		});

		it('unknown slice names are reported together with the violations of the known ones', async () => {
			const violations = await projectSlices(kebabSample)
				.definedBy('src/features/(**)/')
				.shouldNot()
				.containDependency('user-profile', 'order-history')
				.containDependency('aa', 'bb')
				.check();

			expect(violations).toHaveLength(2);
			expect(violations[0]).toEqual(
				new EmptyTestViolation(['aa', 'bb'], undefined, false, 'slices', features)
			);
			expect(violations[1]).toBeInstanceOf(ViolatingEdge);
		});

		it('a slice counts even when all its dependencies stay inside it', async () => {
			// catalog/index.ts only re-exports catalog/catalog-item.ts
			const violations = await projectSlices(kebabSample)
				.definedBy('src/features/(**)/')
				.shouldNot()
				.containDependency('catalog', 'user-profile')
				.check();

			expect(violations).toEqual([]);
		});

		it('ignoring unknown nodes, a diagram component that no file is in fails', async () => {
			const diagram = `
@startuml
  component [user-profile]
  component [order-histroy]
  [user-profile] --> [order-histroy]
@enduml`;

			const violations = await projectSlices(kebabSample)
				.definedBy('src/features/(**)/')
				.should()
				.ignoringUnknownNodes()
				.adhereToDiagram(diagram)
				.check();

			expect(violations).toEqual([
				new EmptyTestViolation(
					['order-histroy'],
					undefined,
					false,
					'slices',
					features
				),
			]);
		});

		it('without ignoring unknown nodes, a diagram component without files is allowed', async () => {
			// Every dependency between slices has to be in the diagram anyway, so a
			// component that is still to be built hides nothing
			const diagram = `
@startuml
  component [user-profile]
  component [order-history]
  component [catalog]
  component [payments]
  [user-profile] --> [order-history]
  [order-history] --> [payments]
@enduml`;

			const violations = await projectSlices(kebabSample)
				.definedBy('src/features/(**)/')
				.should()
				.adhereToDiagram(diagram)
				.check();

			expect(violations).toEqual([]);
		});

		it('allowEmptyTests turns the check off', async () => {
			const options = { allowEmptyTests: true };

			expect(
				await projectSlices(kebabSample)
					.definedBy('srcc/(**)/')
					.shouldNot()
					.containDependency('aa', 'bb')
					.check(options)
			).toEqual([]);
			expect(
				await projectSlices(kebabSample)
					.definedBy('src/features/(**)/')
					.shouldNot()
					.containDependency('aa', 'bb')
					.check(options)
			).toEqual([]);
		});

		describe('in an Nx workspace', () => {
			let workspace: string;

			beforeAll(() => {
				workspace = fs.realpathSync(
					fs.mkdtempSync(path.join(os.tmpdir(), 'archunit-nx-'))
				);
				fs.writeFileSync(path.join(workspace, 'nx.json'), '{}');
				fs.mkdirSync(path.join(workspace, '.nx', 'workspace-data'), {
					recursive: true,
				});
				fs.writeFileSync(
					path.join(workspace, '.nx', 'workspace-data', 'project-graph.json'),
					JSON.stringify({
						nodes: {},
						externalNodes: {},
						dependencies: {
							shop: [
								{
									source: 'shop',
									target: 'feature-cart',
									type: 'static',
								},
							],
							'feature-cart': [
								{
									source: 'feature-cart',
									target: 'shared-ui',
									type: 'static',
								},
								{
									source: 'feature-cart',
									target: 'feature-user',
									type: 'static',
								},
							],
							'feature-user': [
								{
									source: 'feature-user',
									target: 'shared-ui',
									type: 'static',
								},
							],
							'shared-ui': [],
							'shared-util': [],
						},
					})
				);
			});

			afterAll(() => {
				fs.rmSync(workspace, { recursive: true, force: true });
			});

			it('a misspelled project name fails and lists the projects', async () => {
				const violations = await nxProjectSlices(workspace)
					.shouldNot()
					.containDependency('feature-cartt', 'feature-user')
					.check();

				expect(violations).toEqual([
					new EmptyTestViolation(
						['feature-cartt'],
						undefined,
						false,
						'slices',
						[
							'feature-cart',
							'feature-user',
							'shared-ui',
							'shared-util',
							'shop',
						]
					),
				]);
			});

			it('a project without dependencies is a slice', async () => {
				const violations = await nxProjectSlices(workspace)
					.shouldNot()
					.containDependency('shared-util', 'shop')
					.check();

				expect(violations).toEqual([]);
			});

			it('the projects named correctly are checked as before', async () => {
				const violations = await nxProjectSlices(workspace)
					.shouldNot()
					.containDependency('feature-cart', 'feature-user')
					.check();

				expect(violations).toHaveLength(1);
				expect(violations[0]).toBeInstanceOf(ViolatingEdge);
			});
		});
	});

	it('finds not adherent parts in nx projects', async () => {
		jest.spyOn(fs, 'readFileSync').mockReturnValue(
			getExampleNxProjectGraphJsonFileContent()
		);

		const diagram = `
@startuml
  component [is-even]
  component [is-odd]
@enduml
        `;
		const violations = await nxProjectSlices(__dirname)
			.should()
			.ignoringExternalDependencies()
			.adhereToDiagram(diagram)
			.check();

		expect(violations).toContainEqual({
			isNegated: false,
			rule: null,
			projectedEdge: {
				sourceLabel: 'is-even',
				targetLabel: 'is-odd',
				cumulatedEdges: [
					{
						source: 'is-even',
						target: 'is-odd',
						importKinds: [],
						external: false,
					},
				],
			},
		});
	});

	it('ignores parts not listed in architecture diagram', async () => {
		jest.spyOn(fs, 'readFileSync').mockReturnValue(
			getExampleNxProjectGraphJsonFileContent()
		);

		const diagram = `
@startuml
  component [is-even]
@enduml
        `;
		const violations = await nxProjectSlices(__dirname)
			.should()
			.ignoringUnknownNodes()
			.ignoringExternalDependencies()
			.adhereToDiagram(diagram)
			.check();

		expect(violations).toEqual([]);
	});

	it('when project graph cache is located in .nx/workspace-data directory then extracts nx graph', () => {
		const projectGraphFilePath = path.join(
			__dirname,
			'.nx',
			'workspace-data',
			'project-graph.json'
		);

		jest.spyOn(fs, 'existsSync').mockImplementation(
			(filePath) => filePath === projectGraphFilePath
		);
		jest.spyOn(fs, 'readFileSync').mockImplementation((filePath) => {
			if (filePath === projectGraphFilePath) {
				return getExampleNxProjectGraphJsonFileContent();
			}
			throw new Error(`Project graph not located in ${projectGraphFilePath}`);
		});

		expect(extractNxGraph(__dirname)).toEqual(getExampleProjectGraph());
	});

	it('when project graph cache is located in .nx/cache directory then extracts nx graph', () => {
		const projectGraphFilePath = path.join(
			__dirname,
			'.nx',
			'cache',
			'project-graph.json'
		);

		jest.spyOn(fs, 'existsSync').mockImplementation(
			(filePath) => filePath === projectGraphFilePath
		);
		jest.spyOn(fs, 'readFileSync').mockImplementation((filePath) => {
			if (filePath === projectGraphFilePath) {
				return getExampleNxProjectGraphJsonFileContent();
			}
			throw new Error(`Project graph not located in ${projectGraphFilePath}`);
		});

		expect(extractNxGraph(__dirname)).toEqual(getExampleProjectGraph());
	});

	it('when project graph cache is located in neither .nx/workspace-data nor .nx/cache directory then throw file not found error', () => {
		jest.spyOn(fs, 'readFileSync').mockImplementation(() => {
			throw new Error('Project graph not found');
		});

		expect(() => extractNxGraph(__dirname)).toThrow();
	});
});

const getExampleNxProjectGraphJsonFileContent = (): string => {
	const exampleProjectGraph = JSON.stringify({
		nodes: {},
		externalNodes: {},
		dependencies: {
			'is-super-odd': [
				{
					source: 'is-super-odd',
					target: 'npm:tslib',
					type: 'static',
				},
			],
			'is-even': [
				{
					source: 'is-even',
					target: 'npm:tslib',
					type: 'static',
				},
				{
					source: 'is-even',
					target: 'is-odd',
					type: 'static',
				},
			],
			'is-odd': [
				{
					source: 'is-odd',
					target: 'npm:tslib',
					type: 'static',
				},
			],
		},
	});
	return exampleProjectGraph;
};

const getExampleProjectGraph = (): Graph => [
	{
		source: 'is-super-odd',
		target: 'npm:tslib',
		external: true,
		importKinds: [],
	},
	{
		source: 'is-even',
		target: 'npm:tslib',
		external: true,
		importKinds: [],
	},
	{
		source: 'is-even',
		target: 'is-odd',
		external: false,
		importKinds: [],
	},
	{
		source: 'is-odd',
		target: 'npm:tslib',
		external: true,
		importKinds: [],
	},
];
