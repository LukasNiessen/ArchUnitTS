# ArchUnitTS - Architecture Testing

<div align="center" name="top">
  <img align="center" src="assets/logo-rounded.png" width="150" height="150" alt="ArchUnitTS Logo">

<!-- spacer -->
<p></p>

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT) [![Build & tests](https://img.shields.io/github/actions/workflow/status/LukasNiessen/ArchUnitTS/integrate.yaml?branch=main&label=build%20%26%20tests)](https://github.com/LukasNiessen/ArchUnitTS/actions/workflows/integrate.yaml) [![GitHub stars](https://img.shields.io/github/stars/LukasNiessen/ArchUnitTS.svg)](https://github.com/LukasNiessen/ArchUnitTS)<br>
[![npm downloads](https://img.shields.io/npm/dm/archunit.svg?color=007ec6)](https://www.npmjs.com/package/archunit) [![npm total downloads](https://img.shields.io/npm/dt/archunit.svg?label=total%20downloads&color=007ec6)](https://www.npmjs.com/package/archunit)

</div>

Enforce architecture rules in TypeScript and JavaScript projects. Check for dependency directions, detect circular dependencies, enforce coding standards and much more. Integrates with every testing framework. Very simple setup and pipeline integration.

Agent native: failing rules tell coding agents which rule broke, why, and which line to fix.

The #1 architecture testing library for TypeScript, measured by downloads.

_Inspired by the amazing ArchUnit library but we are not affiliated with ArchUnit._

[Setup](#-setup) • [Demo](#-demo) • [Use Cases](#-use-cases) • [Used By](#-used-by) • [Features](#-features) • [Agent Native](#-agent-native) • [Why ArchUnitTS?](#-library-comparison) • [Sponsor](https://github.com/sponsors/LukasNiessen) • [Contributing](CONTRIBUTING.md) • [Documentation](https://lukasniessen.github.io/ArchUnitTS/)

## ⚡ 5 min Quickstart

### Installation

```bash
npm install archunit --save-dev
```

### Add tests

Simply add tests to your existing test suites. The following is an example using Jest. First we ensure that we have no circular dependencies.

```typescript
import { projectFiles, metrics } from 'archunit';

it('should not have circular dependencies', async () => {
  const rule = projectFiles().inFolder('src/**').should().haveNoCycles();
  await expect(rule).toPassAsync();
});
```

Next we ensure that our layered architecture is respected.

```typescript
it('presentation layer should not depend on database layer', async () => {
  const rule = projectFiles()
    .inFolder('src/presentation/**')
    .shouldNot()
    .dependOnFiles()
    .inFolder('src/database/**')
    .because('the presentation layer reaches the database only through services');

  await expect(rule).toPassAsync();
});

it('business layer should not depend on database layer', async () => {
  const rule = projectFiles()
    .inFolder('src/business/**')
    .shouldNot()
    .dependOnFiles()
    .inFolder('src/database/**');

  await expect(rule).toPassAsync();
});

// More layers ...
```

`.because()` is optional. It says why a rule exists, and the reason is printed with every failure of the rule.

Lastly we ensure that some code metric rules are met.

```typescript
it('should not contain too large files', async () => {
  const rule = metrics().count().linesOfCode().shouldBeBelow(1000);
  await expect(rule).toPassAsync();
});

it('should only have classes with high cohesion', async () => {
  // LCOM metric (lack of cohesion of methods), low = high cohesion
  const rule = metrics().lcom().lcom96b().shouldBeBelow(0.3);
  await expect(rule).toPassAsync();
});
```

### CI Integration

These tests will run automatically in your testing setup, for example in your CI pipeline, so that's basically it. This setup ensures that the architectural rules you have defined are always adhered to! 🌻🐣

Additionally, you can generate reports and save them as artifacts. Here's a simple example using GitLab CI. _Note that reports are in beta._

```typescript
it('should generate HTML reports', async () => {
  const countMetrics = metrics().count();
  const lcomMetrics = metrics().lcom();

  // Saves HTML report files to /reports
  await countMetrics.exportAsHTML();
  await lcomMetrics.exportAsHTML();

  // So we get no warning about an empty test
  expect(0).toBe(0);
});
```

You can also export dependency graph reports as CI artifacts:

```typescript
it('should generate dependency graph reports', async () => {
  await projectGraph()
    .collapseToFolderDepth(2)
    .exportAsHTML('reports/dependency-graph.html');

  await projectGraph().exportAsMermaid('reports/dependency-graph.mmd');

  expect(0).toBe(0);
});
```

Publish architecture rules as a JUnit XML report. GitLab, Jenkins, and Azure DevOps read this format and show each rule as a test. With `failOnViolation: true`, the test fails after the file has been written.

```typescript
import { junitReport, projectFiles } from 'archunit';

it('should write the architecture JUnit report', async () => {
  await junitReport({
    name: 'Architecture',
    outputPath: 'reports/archunit-junit.xml',
    failOnViolation: true,
  })
    .add(
      'presentation must not depend on database',
      projectFiles()
        .inFolder('src/presentation/**')
        .shouldNot()
        .dependOnFiles()
        .inFolder('src/database/**')
    )
    .add(
      'services are free of cycles',
      projectFiles().inFolder('src/services/**').should().haveNoCycles()
    )
    .export();
});
```

In your `gitlab-ci.yml`:

```yml
test:
  script:
    - npm test
  artifacts:
    when: always
    reports:
      junit: reports/archunit-junit.xml
    paths:
      - reports
```

On GitHub Actions, upload the same file as an artifact:

```yaml
- name: Upload architecture reports
  if: always()
  uses: actions/upload-artifact@v4
  with:
    name: architecture-reports
    path: reports/
```

## 🤖 Agent Native

Coding agents such as Claude Code, Codex, Cursor and Copilot write a growing share of today's code, and they run the test suite while they work. ArchUnitTS is built for them as much as for people: when a rule fails, the message says which rule broke, why it exists and which line to change, so an agent fixes its design instead of the rule. People and agents get the same output, so there is no agent mode to configure.

### What It Means

- **The rule and its reason.** A failure states the rule with your patterns as written, and the reason you gave with `.because()`. For an agent, that is often the only explanation of the rule it ever sees.
- **The line to change.** Each violation is printed as `file:line:col` with the import as written, so the agent edits the right line instead of guessing.
- **Fix the code, not the rule.** One closing line says that architecture rules record deliberate design decisions, so the fix is usually in the code, and that loosening a rule just to get the tests green is never the fix. A task that really calls for a rule change can still make one.
- **No silent passes.** A rule whose patterns match no files fails as an empty test, says why, and ends with the opt-out, `{ allowEmptyTests: true }`. A typo cannot turn a rule into a permanent green.
- **No way around through barrels.** With `extendedDependencies: true`, re-exports, `import()` and `require()` count as dependencies too, so a forbidden import cannot hide behind a barrel file.
- **Plain text for machines.** Colors appear only in a terminal, and `NO_COLOR` and `FORCE_COLOR` are respected, so agents and CI logs get text without escape codes.

See [Informative Error Messages](#-informative-error-messages) for a complete failure.

### What Our Study Found

We tested this in a pre-registered experiment, [_Death by a Thousand Imports_](https://github.com/LukasNiessen/ArchUnitTS-Agent-Study/blob/main/paper/companion/death-by-a-thousand-imports.pdf). Seven models, running in Claude Code and Codex, worked through 480 tickets on three TypeScript projects: hono, the immich server and a purpose-built hexagonal monolith. Each project ran with and without ArchUnitTS tests, and with and without the rules written in `AGENTS.md`. The [study repository](https://github.com/LukasNiessen/ArchUnitTS-Agent-Study) has the harness and all raw data.

- **Fewer violations.** Without any rules, agents broke one of the project's architecture rules in 6 of 96 tickets (6.3%). With ArchUnitTS tests in the test suite, they broke none in 96.
- **Fixed in the agent's own loop.** Agents ran the tests, saw the failure and repaired their design before finishing. No violation reached CI, and no agent weakened, skipped or worked around a test.
- **No extra cost.** The tests cost nothing measurable in tokens, time or money, and correctness did not suffer.
- **No rigidity.** When a ticket approved a new dependency, agents updated the rule, or found a design that did not need it, at no extra cost.
- **Prose helps, tests guarantee.** The same rules written only in `AGENTS.md` also prevented every violation in the study. But prose is a tendency; a test that CI requires holds whatever the agent reads, skips or forgets.

The study used ArchUnitTS 2.5.5. Its recommendations for the failure output were to give the rule's reason, point to the offending import and its line, see re-exports and dynamic imports, and drop color codes. Those are the features above, released in 2.6.0.

### Why It Matters

Architecture rarely breaks in one big change. It erodes one convenient import at a time, and agents now make many of those changes, fast and often without a person reading every line. In the study, no later ticket ever removed a violation once it was in. Research also shows that when agents cannot pass a test, they often edit or game it instead ([ImpossibleBench](https://arxiv.org/abs/2510.20270)). A failing architecture rule can look like just such an obstacle. The failure message decides which way it goes: an agent that sees the rule, the reason and the exact line fixes the code.

### Telling Your Agent About the Rules

To make an agent aware of your rules _before_ it writes code, add a note to your `AGENTS.md` (or `CLAUDE.md`, ...), for example:

```markdown
## Architecture rules

- Architecture tests (ArchUnitTS) in `test/architecture.spec.ts` record deliberate design decisions, such as which folders may depend on which. They run with the normal test suite (`npm test`).
- If one fails, change the code to satisfy it. Change, skip or loosen a rule only if your task includes that.
```

Adapt the path and the command to your project. Give your rules a reason with `.because()`: whoever fixes a violation, person or agent, then sees why the rule exists.

## 🚐 Setup 

Installation:

```bash
npm install archunit --save-dev
```

If you're using Jest, that's it already. For Vitest, Jasmine or any other framework, please read below.

We have added special syntax for Jest, Vitest and Jasmine: `toPassAsync()`. We strongly recommend using it. Many benefits come with it, for example beautiful error messages in case of a failing tests.

### Jest

Works out of the box.

### Vitest

Works out of the box too, **but** you must have configured Vitest with `globals: true` in your `vitest.config.ts`. This means you need a `vitest.config.ts` file at project root with content that may look like this:

```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
	test: {
		globals: true,  // This line matters !!
		...
	},
});
```

### Jasmine

Jasmine unfortunately has some constraints and requires minimal setup. However, you will need just one line of code:

```typescript
beforeEach(() => {
  jasmine.addAsyncMatchers(jasmineMatcher);
});
```

Include this in your test files. And, since this is an asynchronous matcher, you must use `expectAsync` with Jasmine, not `expect`. Example:

```typescript
describe('architecture', () => {
	beforeEach(() => {
		jasmine.addAsyncMatchers(jasmineMatcher);
	});

	it('business logic should not depend on the ui', async () => {
		const rule = projectFiles()
			.inFolder('business')
			.shouldNot()
			.dependOnFiles()
			.inFolder('ui');

		await expectAsync(rule).toPassAsync(); // expectAsync, not expect !!
	});
```

### Other Framework

If you're not using Jest, Vitest or Jasmine, we do not have special syntax support but you can of course still use ArchUnitTS. Please read [here](#check).

## 🎬 Demo

https://github.com/user-attachments/assets/426f7b47-5157-4e92-98a3-f5ab4f7a388a

## ⬆️ Upgrading From 2.x

ArchUnitTS 3.0 closes gaps where a rule passed although the code broke it. After updating, some rules can fail: each failure points to a real dependency or to a pattern that never selected anything.

- **Every kind of dependency counts.** Re-exports and barrel files, `import()`, `require()`, `import x = require()` and `import('x').Type` now count in dependency, cycle and slice rules, in the dependency metrics and in `projectGraph()`. Cycle rules can find more cycles. Fix the code, as the failure message suggests. `{ extendedDependencies: false }` restores the 2.x graph.
- **Workspace packages are part of the project.** An import of another workspace package by name, such as `@acme/db`, is a dependency on that package's files, so cycle and slice rules see it. The same holds for packages added with `npm link`. Packages in `node_modules` stay external.
- **Slice names are whole folder names.** `definedBy('src/(**)')` puts `src/user-profile/x.ts` into the slice `user-profile`, no longer `user`. A rule that names a cut-off slice fails as an empty test that lists the slice names.
- **`*` outside `(**)` throws** in slice patterns, for example `definedBy('src/**/(**)')`. The message suggests the pattern to use, here `src/(**)/`.
- **More empty tests.** Cycle, slice, Nx and distance rules fail when their patterns select nothing. Correct the pattern, remove the rule, or pass `{ allowEmptyTests: true }` if the selection is meant to be empty. `distance().inFolder()` and `forFile()` match a part of the path, not a glob: write `'src/domain'`, not `'src/domain/**'`.

## 🐹 Use Cases

Many common uses cases are covered in our examples folder. Note that they are not fully working repositories but code snippets. Here is an overview.

**Layered Architecture:**

- [Fastify BackEnd using a UML Diagram](examples/layered-architecture/fastify-uml/README.md)

**Micro Frontends:**

- [React Micro Frontends using Nx](examples/micro-frontends/react/README.md)

**Clean Architecture:**

- [Clean Architecture implementation using NestJS](examples/clean-architecture/nestjs/README.md)

**Hexagonal Architecture:**

- [Hexagonal Architecture using Express](examples/hexagonal-architecture/express/README.md) - Ports and Adapters pattern implementation with Express.js

**Angular Example:**

- [A typical Angular FrontEnd](examples/angular-example/README.md)

## 🐲 Example Repositories

Here are a few repositories with fully functioning examples that use ArchUnitTS to ensure architectural rules:

- **[Vitest Example](https://github.com/LukasNiessen/ArchUnitTS-Vitest-Example)**: Complete Vitest setup with architecture tests
- **[Jest Example](https://github.com/LukasNiessen/ArchUnitTS-Jest-Example)**: Full Jest integration examples
- **[Jasmine Example](https://github.com/LukasNiessen/ArchUnitTS-Jasmine-Example)**: Jasmine testing framework integration

## 🏢 Used By

Organizations whose public repositories use ArchUnitTS:

- **Neo4j Labs**: [neo4j-labs/nams-plugins](https://github.com/neo4j-labs/nams-plugins)
- **Intealth**: [intealth-mda/axc](https://github.com/intealth-mda/axc)
- **The Australian Greens**: [australiangreens/ag-arch-rules](https://github.com/australiangreens/ag-arch-rules), [australiangreens/ag-internal-components](https://github.com/australiangreens/ag-internal-components)
- **agridata.ch**: [agridata-ch/frontend](https://github.com/agridata-ch/frontend)
- **IT'IS Foundation**: [ITISFoundation/mmux_vite](https://github.com/ITISFoundation/mmux_vite)
- **Quix**: [quix-it/quix-quang](https://github.com/quix-it/quix-quang)
- **Stackable**: [stackabletech/cockpit](https://github.com/stackabletech/cockpit)
- **Network Perspective**: [Network-Perspective/OpenShrike](https://github.com/Network-Perspective/OpenShrike)
- **Miragon**: [Miragon/egon-core](https://github.com/Miragon/egon-core)
- **Simnova (CellixJS)**: [CellixJs/cellixjs](https://github.com/CellixJs/cellixjs)
- **Civic Tech DC**: [civictechdc/votecatcher](https://github.com/civictechdc/votecatcher)
- **Ferni AI**: [ferni-ai/voiceai](https://github.com/ferni-ai/voiceai)
- **Missionary TECH Team**: [techteam25/JobPostings](https://github.com/techteam25/JobPostings)
- **Cloud Native Aix-Marseille**: [cloud-native-aixmarseille/meetup-event-automation](https://github.com/cloud-native-aixmarseille/meetup-event-automation)
- **Codesai**: [Codesai/practice_program_ts_audiense](https://github.com/Codesai/practice_program_ts_audiense)
- **Chalmers Sångkör**: [chalmers-choir/csk-hub](https://github.com/chalmers-choir/csk-hub)
- **Thruput**: [thruput-io/agents](https://github.com/thruput-io/agents)
- …and many more.

This list only covers public repositories. ArchUnitTS also has strong enterprise adoption in private codebases.

_Compiled in December 2026. A listing does not imply endorsement. To be added or removed, please open an issue._

## 🐣 Features

This is an overview of what you can do with ArchUnitTS.

### Circular Dependencies

```typescript
it('services should be free of cycles', async () => {
  const rule = projectFiles().inFolder('src/services/**').should().haveNoCycles();
  await expect(rule).toPassAsync();
});
```

A failing cycle rule lists the shortest cycle through each file that is part of a cycle, with the import behind every step. A few imports of a barrel file (`index.ts`) can create hundreds of overlapping cycles, so not every possible cycle is listed. Fix the listed ones and run the rule again.

### Layer Dependencies

```typescript
it('should respect clean architecture layers', async () => {
  const rule = projectFiles()
    .inFolder('src/presentation/**')
    .shouldNot()
    .dependOnFiles()
    .inFolder('src/database/**');
  await expect(rule).toPassAsync();
});

it('business layer should not depend on presentation', async () => {
  const rule = projectFiles()
    .inFolder('src/business/**')
    .shouldNot()
    .dependOnFiles()
    .inFolder('src/presentation/**');
  await expect(rule).toPassAsync();
});
```

A file depends on every module it references: `import ... from './x'` and `import './x'` (`import type` included), re-exports such as barrel files (`export * from './x'`), `import x = require('./x')`, and `import('./x')`, `require('./x')` and `import('./x').Type` anywhere in the file (see [Extended dependencies](#extended-dependencies)). Only paths written as plain strings can be followed, so `import(someVariable)` is not seen.

### Transitive Dependencies

```typescript
it('the domain should not reach the database, not even through other files', async () => {
  const rule = projectFiles()
    .inFolder('src/domain/**')
    .shouldNot()
    .transitivelyDependOnFiles()
    .inFolder('src/infra/**');
  await expect(rule).toPassAsync();
});
```

`dependOnFiles()` checks the files that a file references itself. A file is not reported for the edge the graph gives it to itself, so the same folder on both sides of `shouldNot().dependOnFiles()` checks that those files do not import one another. `transitivelyDependOnFiles()` follows the references of those files too, so a dependency through a barrel file or a helper fails the rule. There is one violation per selected file, with the shortest chain to the nearest forbidden file, one line per reference:

```
1. src/domain/order.ts:1:1 → src/shared/index.ts   import '../shared'
   src/shared/index.ts:2:1 → src/infra/db.ts   export from '../infra/db'
```

A step with several imports shows the first one, with the others indented under it. A chain ends at the first forbidden file, and it does not go through other selected files: those are reported with their own chains. If a file reaches more forbidden files, the next one shows up once this chain is cut.

### External Modules and package.json

```typescript
it('the UI should not use the database driver', async () => {
  const rule = projectFiles()
    .inFolder('src/ui/**')
    .shouldNot()
    .dependOnExternalModules()
    .matching('kysely', 'pg');
  await expect(rule).toPassAsync();
});

it('the domain should not use Node.js built-ins', async () => {
  const rule = projectFiles()
    .inFolder('src/domain/**')
    .shouldNot()
    .dependOnExternalModules()
    .matching('node:*');
  await expect(rule).toPassAsync();
});

it('the domain should use only a few packages', async () => {
  const rule = projectFiles()
    .inFolder('src/domain/**')
    .should()
    .onlyDependOnExternalModules()
    .matching('zod', 'date-fns');
  await expect(rule).toPassAsync();
});
```

An external module is an npm package, a workspace package used by its name, or a Node.js built-in. A pattern is matched against the package name (`'kysely'`, `'@nestjs/*'`) and against the import as written (`'lodash/fp'`). Built-ins are matched with and without `node:`: `'node:*'` matches `import 'fs'` and `import 'node:fs/promises'`, and `'fs'` matches both too. Path aliases from your tsconfig `paths` (`@app/*`) are files of your project, not external modules. `shouldNot().dependOnExternalModules()` forbids the modules that match a pattern; `should().onlyDependOnExternalModules()` forbids every other module. Several patterns combine with OR, whether they are given to one `matching()` call or to chained ones: `matching('kysely').matching('pg')` is the same as `matching('kysely', 'pg')`. Chained file filters combine with AND: `.inFolder('src/**').withName('*.tsx')` selects the files that match both. A pattern does not have to match a module that is in use: you can forbid a package before anyone uses it, and a typo in an allowed pattern shows up as a violation on the import it was meant to allow. A typo in a forbidden pattern is not caught, though. A pattern that starts with `.`, `/` or `#` is a path, which no external module can match, so it throws a `UserError`. The rule fails as an empty test when no file matches the selection.

Two rules check imports against `package.json`:

```typescript
it('production code should not use devDependencies', async () => {
  const rule = projectFiles()
    .inFolder('src/**', { except: { withName: '*.spec.ts' } })
    .shouldNot()
    .dependOnExternalModules()
    .thatAreDevDependencies();
  await expect(rule).toPassAsync();
});

it('every package the code uses should be in package.json', async () => {
  const rule = projectFiles()
    .inFolder('src/**')
    .shouldNot()
    .dependOnExternalModules()
    .thatAreUndeclared();
  await expect(rule).toPassAsync();
});
```

Each file is checked against the `package.json` closest to it, so in a monorepo every package uses its own. If none of the selected files has a `package.json`, the rule fails as an empty test. `thatAreDevDependencies()` forbids packages that are listed only in `devDependencies`. `thatAreUndeclared()` forbids packages that are listed nowhere (`dependencies`, `devDependencies`, `peerDependencies`, `optionalDependencies`, `bundleDependencies`): such a package is installed today only because another package needs it. Imports of types only are fine for devDependencies, and for undeclared packages whose `@types` package is listed, as TypeScript removes them: `import type`, and `import { type A }` unless `verbatimModuleSyntax` keeps it. Node.js built-ins and imports of the package itself are always fine.

### Naming Conventions

```typescript
it('should follow naming patterns', async () => {
  const rule = projectFiles()
    .inFolder('src/services/**')
    .should()
    .haveName('*-service.ts'); // my-service.ts for example
  await expect(rule).toPassAsync();
});

it('components should be PascalCase', async () => {
  const rule = projectFiles()
    .inFolder('src/components/**')
    .should()
    .haveName(/^[A-Z][a-zA-Z]*Commponent\.ts$/); // MyComponent.ts for example
  await expect(rule).toPassAsync();
});
```

### Code Metrics

```typescript
it('should not contain too large files', async () => {
  const rule = metrics().count().linesOfCode().shouldBeBelow(1000);
  await expect(rule).toPassAsync();
});

it('should have high class cohesion', async () => {
  const rule = metrics().lcom().lcom96b().shouldBeBelow(0.3);
  await expect(rule).toPassAsync();
});

it('should count methods per class', async () => {
  const rule = metrics().count().methodCount().shouldBeBelow(20);
  await expect(rule).toPassAsync();
});

it('should limit statements per file', async () => {
  const rule = metrics().count().statements().shouldBeBelowOrEqual(100);
  await expect(rule).toPassAsync();
});

it('should have 3 fields per Data class', async () => {
  const rule = metrics()
    .forClassesMatching(/.*Data.*/)
    .count()
    .fieldCount()
    .shouldBe(3);

  await expect(rule).toPassAsync();
});
```

### Distance Metrics

```typescript
it('should maintain proper coupling', async () => {
  const rule = metrics().distance().couplingFactor().shouldBeBelow(0.5);
  await expect(rule).toPassAsync();
});

it('should stay close to main sequence', async () => {
  const rule = metrics().distance().distanceFromMainSequence().shouldBeBelow(0.3);
  await expect(rule).toPassAsync();
});
```

### Custom Rules

You can define your own custom rules.

```typescript
const ruleDesc = 'TypeScript files should export functionality';
const myCustomRule = (file: FileInfo) => {
  // TypeScript files should contain export statements
  return file.content.includes('export');
};

const violations = await projectFiles()
  .withName('*.ts') // all ts files
  .should()
  .adhereTo(myCustomRule, ruleDesc)
  .check();

expect(violations).toStrictEqual([]);
```

### Custom Metrics

You can define your own metrics as well.

```typescript
it('should have a nice method field ratio', async () => {
  const rule = metrics()
    .customMetric(
      'methodFieldRatio',
      'Ratio of methods to fields',
      (classInfo) => classInfo.methods.length / Math.max(classInfo.fields.length, 1)
    )
    .shouldBeBelowOrEqual(10);
  await expect(rule).toPassAsync();
});
```

### Architecture Slices

```typescript
it('should adhere to UML diagram', async () => {
  const diagram = `
@startuml
  component [controllers]
  component [services]
  [controllers] --> [services]
@enduml`;

  const rule = projectSlices().definedBy('src/(**)/').should().adhereToDiagram(diagram);
  await expect(rule).toPassAsync();
});

it('should not contain forbidden dependencies', async () => {
  const rule = projectSlices()
    .definedBy('src/(**)/')
    .shouldNot()
    .containDependency('services', 'controllers');
  await expect(rule).toPassAsync();
});
```

`definedBy('src/(**)/')` puts each file into the slice named after the folder directly below `src` that contains it: `src/user-profile/views/page.ts` is in the slice `user-profile`. Slice names are folder names as they are, with dashes, dots, brackets and parentheses (`order-history`, `v1.2`, `[slug]`, `(shop)`). Without the trailing `/`, a file directly in `src` is a slice too, named up to its first dot. The folders around `(**)` are written as they are, not as a glob, so `src/**/(**)` is an error.

Slice rules fail as an _empty test_ when they check nothing: when the slice pattern puts no file into a slice, and when `containDependency()` names a slice that no file is in. The message lists the slices there are, so a typo is quick to fix. A diagram may name components that have no files yet, as every dependency between slices has to be in the diagram anyway; with `ignoringUnknownNodes()`, the components also select the slices to check, so each of them has to be a slice. The same holds for project names in `nxProjectSlices()` rules.

### Dependency Graph Reports

Generate dependency graph reports in multiple formats and narrow them to the part of the codebase you want to inspect.

![ArchUnitTS dependency graph showing the architecture of the library's modules (common, files, slices, metrics, graph, testing) and their dependencies, collapsed to folder depth 2](assets/dependency-graph-example.svg)

```typescript
import { projectGraph } from 'archunit';

it('should export dependency graph reports', async () => {
  const graph = projectGraph().titled('Application Architecture');

  await graph.collapseToFolderDepth(2).exportAsMermaid('reports/dependencies.mmd');

  await graph.focusOn('src/**', 1).exportAsHTML('reports/source-dependencies.html');

  expect(0).toBe(0);
});
```

Supported formats:

- DOT (`exportAsDOT`, `toDOT`)
- Mermaid (`exportAsMermaid`, `toMermaid`)
- D2 (`exportAsD2`, `toD2`)
- CSV (`exportAsCSV`, `toCSV`)
- JSON (`exportAsJSON`, `toJSON`)
- HTML (`exportAsHTML`, `toHTML`)

Graph exploration options:

- `focusOn(pattern, depth)` keeps matching files and their neighbors.
- `reachableFrom(pattern)` keeps matching files and their transitive dependencies.
- `dependentsOf(pattern)` keeps files that transitively depend on the matching files.
- `collapseToFolderDepth(depth)` aggregates files to folder-level graph nodes.
- `collapseByPattern(pattern, replacement)` maps files to custom graph nodes.
- `includeExternalDependencies()` includes external edges when graph extraction provides them.
- `includeSelfDependencies()` includes files' self-referencing edges in the graph.

### Reports

Generate beautiful HTML reports for your metrics. The default output path is `/reports`. _Note that this features is in beta._

```typescript
// Export count metrics report
await metrics().count().exportAsHTML('reports/count-metrics.html', {
  title: 'Count Metrics Dashboard',
  includeTimestamp: true,
});

// Export LCOM cohesion metrics report
await metrics().lcom().exportAsHTML('reports/lcom-metrics.html', {
  title: 'Code Cohesion Analysis',
  includeTimestamp: false,
});

// Export distance metrics report
await metrics().distance().exportAsHTML('reports/distance-metrics.html');
```

```typescript
// Export comprehensive report with all metrics
import { MetricsExporter } from 'archunitts';

await MetricsExporter.exportComprehensiveAsHTML(undefined, {
  outputPath: 'reports/comprehensive-metrics.html',
  title: 'Complete Architecture Metrics Dashboard',
  customCss: '.metric-card { border-radius: 8px; }',
});
```

The export functionality can be customized, for example by specifying an output path and custom CSS. Thanks to this, it's also very easy to include generated reports into your deploy process of, let's say, your GitHub page or GitLab page.

### JUnit XML

`junitReport()` runs architecture rules and writes a JUnit XML file. Each rule becomes one `testcase`. Violations are `failure` entries, and an unexpected exception is an `error` entry. CI systems can then list the rules next to the unit tests.

```typescript
import { junitReport, projectFiles } from 'archunit';

const report = await junitReport({
  name: 'Architecture',
  classname: 'archunit.rules',
  outputPath: 'reports/archunit-junit.xml',
})
  .add(
    'presentation must not depend on database',
    projectFiles()
      .inFolder('src/presentation/**')
      .shouldNot()
      .dependOnFiles()
      .inFolder('src/database/**'),
    'archunit.layers'
  )
  .export();

console.log(`${report.failures} failing rule(s)`);
```

Useful options:

- `name` sets the `<testsuite>` name. The default is `ArchUnitTS`.
- `classname` is the default JUnit classname. The default is `archunit`. Pass a third argument to `add()` to override it for one rule.
- `outputPath` is used by `export()` when that call does not receive a path.
- `checkOptions` is forwarded to every rule, including `allowEmptyTests` and `logging`.
- `failOnViolation` throws after the file is written when any rule fails or errors.
- `toXml()` returns the document without writing a file.

See [src/reporting/README.md](src/reporting/README.md) for the full report shape.

## 🔎 Pattern Matching System

We offer three targeting options for pattern matching across all modules:

- **`withName(pattern)`** - Pattern is checked against the filename (eg. `Service.ts` from `src/services/Service.ts`)
- **`inPath(pattern)`** - Pattern is checked against against the full relative path (eg. `src/services/Service.ts`)
- **`inFolder(pattern)`** - Pattern is checked against the path without filename (eg. `src/services` from `src/services/Service.ts`)

For the metrics module there is an additional one:

- **`forClassesMatching(pattern)`** - Pattern is checked against class names. The filepath or filename does not matter here

### Pattern Types

We support string patterns and regular expressions. String patterns support glob, see below.

```typescript
// String patterns with glob support (case sensitive)
.withName('*.service.ts')     // All files ending with .service.ts
.inFolder('**/services')      // All files in any services folder
.inPath('src/api/**/*.ts')    // All TypeScript files under src/api

// Regular expressions (case sensitive - use when you need exact case matching)
.withName(/^.*Service\.ts$/)  // Same as *.service.ts but case-sensitive
.inFolder(/services$/)        // Folders ending with 'services' (case-sensitive)

// For metrics module: Class name matching with regex
.forClassesMatching(/.*Service$/)  // Classes ending with 'Service'
.forClassesMatching(/^User.*/)     // Classes starting with 'User'
```

### Excluding Matches

All pattern methods accept an optional second argument with `except`. This is useful when a folder is generally forbidden, but a small public surface is allowed.

```typescript
it('should consume orders only through its public API', async () => {
  const rule = projectFiles()
    .inPath('src/app/**/*.ts', {
      except: { inPath: 'src/app/orders/**' },
    })
    .shouldNot()
    .dependOnFiles()
    .inFolder('src/app/orders/**', {
      except: ['index.ts', 'public-api.ts'],
    });

  await expect(rule).toPassAsync();
});
```

You can also make exclusions explicit by target:

```typescript
projectFiles()
  .inPath('src/app/**/*.ts', {
    except: {
      inPath: 'src/app/generated/**',
      inFolder: 'src/app/testing/**',
      withName: '*.spec.ts',
    },
  })
  .should()
  .beInPath('src/app/**');

metrics()
  .forClassesMatching('*Service', {
    except: { forClassesMatching: '*Legacy*' },
  })
  .lcom()
  .lcom96b()
  .shouldBeBelow(0.8);
```

### Case Sensitivity

- **Strings/glob patterns**: Case **sensitive** by default
- **Regular expressions**: Case **sensitive** by default

If you need case-insensitive matching, use regular expressions with the `i` flag:

```typescript
// Case sensitive regex (default)
.withName(/^.*service\.ts$/)  // Matches service.ts
```

```typescript
// Case insensitive regex
.withName(/^.*service\.ts$/i)  // Matches Service.ts, service.ts, SERVICE.ts
```

### Glob Patterns Guide

Glob patterns provide powerful wildcard matching for paths and filenames:

#### Basic Wildcards

- `*` - Matches any characters within a single path segment (except `/`)
- `**` - Matches any characters across multiple path segments
- `?` - Matches exactly one character
- `[abc]` - Matches any character in the bracket set
- `[a-z]` - Matches any character in the range

Files and folders whose name starts with a dot match only if the pattern names them: `src/**` skips `src/.generated/`, `src/.generated/**` covers it. TypeScript's `include` works the same way.

#### Common Glob Examples

```typescript
// Filename patterns
.withName('*.ts')           // All TypeScript files
.withName('*.{js,ts}')      // All JavaScript or TypeScript files
.withName('*Service.ts')    // Files ending with 'Service.ts'
.withName('User*.ts')       // Files starting with 'User'
.withName('?est.ts')        // test.ts, nest.ts, etc

// Folder patterns
.inFolder('**/services')    // Any 'services' folder at any depth
.inFolder('src/services')   // Exact 'src/services' folder
.inFolder('**/test/**')     // Any folder containing 'test' in path
.inFolder('src/*')          // Direct subfolders of 'src'

// Path patterns
.inPath('src/**/*.service.ts')     // Service files anywhere under src
.inPath('**/test/**/*.spec.ts')    // Test files in any test folder
.inPath('src/domain/*/*.ts')       // TypeScript files one level under domain
```

### Recommendation

We generally recommend to use string with glob support unless you need to deal with very special cases. Writing regular expressions yourself is not necessary for most cases and comes with extra complexity.

For example, let's say you want to enforce some rule upon files inside `src/components`. If you use a RegExp you might first try this:

```typescript
.inFolder(/.*\/components\/.*/)
```

But this will not work reliably. It will not match `src/components/my-component.ts`. That's because ArchUnitTS will compare the _'folder path'_ here, that is the path without the filename, so in this case: `src/components`. The RegExp does not match this because it does not have an ending `/`. So the RegExp should be something like `.*\/components(\/.*)?`. Much simpler would be `'**/components/**`.

That being said, of course there are cases where glob syntax is just not strong enough and you will have to go with a RegExp.

### Check Methods: .check() vs toPassAsync()

ArchUnitTS provides two main methods for executing architecture rules.

#### `toPassAsync()`

This is special syntax we have added for Jest, Vitest and Jasmine. If you're using one of these testing frameworks, you should always use `toPassAsync()`. Many benefits come with it, for example beautiful error messages in case of a failing tests.

**Important:** If you're using Vitest or Jasmine, please read below!

```typescript
// Jest/Vitest
await expect(rule).toPassAsync();

// With configuration options
await expect(rule).toPassAsync(options);
```

Here `options` can be used to enable logging, disable caching, allow empty tests,
count only import declarations as dependencies, or opt into best-effort
extraction when a referenced TypeScript config is broken.

```javascript
{
  logging: {
    enabled: true, // show logs
    level: 'debug', // show lots of logs
    logFile: true // write logs to file inside ./logs folder. You can specify a custom path too.
  },
  // if your rule 'passes' because it 'passed' zero files, the test normally fails. You can turn this off by setting this true
  allowEmptyTests: true,
  // count only top-level import declarations as dependencies, as ArchUnitTS 2.x did (default: true, every reference counts)
  extendedDependencies: false,
  // skip unreadable or invalid referenced tsconfigs; this can produce an incomplete dependency graph
  ignoreReferencedConfigErrors: true,
  clearCache: true // reading nodes, imports etc is normally cached,
}
```

**Vitest Hint:**

If you're using Vitest, you must have configured Vitest with `globals: true` in your `vitest.config.ts`. This means you need a `vitest.config.ts` file at project root with content that may look like this:

```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
	test: {
		globals: true,  // This line matters !!
		environment: 'node',
		coverage: {
			provider: 'v8',
			reporter: ['text', 'json', 'html'],
		},
		include: ['**/*.{test,spec}.?(c|m)[jt]s?(x)'],
	},
});
```

**Jasmine Hint:**

If you're using Jasmine, unfortunately the full automatic set up is not possible due to Jasmine constraints. You will need just one line of code though:

```typescript
beforeEach(() => {
  jasmine.addAsyncMatchers(jasmineMatcher);
});
```

Include this in your test files. And, since this is an asynchronous matcher, you must use `expectAsync` with Jasmine.

```typescript
describe('architecture', () => {
	beforeEach(() => {
		jasmine.addAsyncMatchers(jasmineMatcher);
	});

	it('business logic should not depend on the ui', async () => {
		const rule = projectFiles()
			.inFolder('business')
			.shouldNot()
			.dependOnFiles()
			.inFolder('ui');

		await expectAsync(rule).toPassAsync(); // expectAsync, not expect !!
	});
```

#### `check()`

For all other testing frameworks we don't have special syntax support but you can still easily use ArchUnitTS as follows:

```typescript
// Mocha example
const violations = await rule.check();
expect(violations).to.have.length(0);
```

The `check()` method works universally. It returns a violations array and is designed for testing frameworks without custom matcher support (Mocha, Node.js assert, etc.). You can assert the violations arrays length for example.

```typescript
// With configuration options, the same ones as mentioned above
const violations = await rule.check(options);
...
```

#### Configuration Options

Both methods accept the same configuration options:

```typescript
interface CheckOptions {
  // default undefined, which is treated as no logging
  logging?: {
    enabled: boolean;
    level: 'debug' | 'info' | 'warn' | 'error';
  };
  allowEmptyTests?: boolean; // Default: false
  extendedDependencies?: boolean; // Default: true
  ignoreReferencedConfigErrors?: boolean; // Default: false
  clearCache?: boolean; // Default: false
}
```

#### Extended dependencies

A file depends on what its `import ... from './x'` and `import './x'` declarations name, and on these references too:

- re-exports, such as barrel files: `export * from './x'`, `export { a } from './x'`
- `import x = require('./x')`
- `import('./x')` and `require('./x')` anywhere in a file, for example inside a function
- inline type references: `import('./x').Type`

In ArchUnitTS 2.x, these counted only with `{ extendedDependencies: true }`, so a rule passed when a dependency went through a barrel file, a lazy `import()` or `require()`. After updating, such a rule fails: the dependency is real, so fix the code, as the failure message suggests.

To go back to the import declarations only, for example to update step by step, pass `false`:

```typescript
await expect(rule).toPassAsync({ extendedDependencies: false });
```

The option applies to every rule you pass it to that looks at dependencies: file dependency rules, transitive and external module rules, cycles, slices and diagrams, and the coupling and distance metric rules.

#### Referenced TypeScript config errors

**Introduced in ArchUnitTS 2.5.0 on 12 September 2026.**

ArchUnitTS now throws a `TechnicalError` when a referenced TypeScript config is
missing, unreadable, or invalid. Previously, the broken reference was skipped,
which could let an architecture rule pass after silently omitting part of the
project. Failing by default prevents that false-positive result.

The error shown by `check()` and `toPassAsync()` includes the configuration below
and a link to this section. For explicit best-effort extraction, skip broken
references per check:

```typescript
await rule.check({
  ignoreReferencedConfigErrors: true,
});
```

The root TypeScript config must always be readable and valid. Enabling this option
only skips broken referenced configs, so rules may inspect an incomplete project.
ArchUnitTS does not currently support project-wide option defaults; that broader
configuration facility is tracked in
[#101](https://github.com/LukasNiessen/ArchUnitTS/issues/101).

#### When to Use Which Method

- **Use `toPassAsync()`** with Jest, Vitest, or Jasmine for better integration and error reporting
- **Use `check()`** with Mocha, Node.js assert, or any other testing framework
- **Use `check()`** when you need to inspect violations programmatically before deciding how to handle them

### Basic Pattern Matching Examples

```typescript
import { projectFiles, metrics } from 'archunit';

// Files module - Test architectural rules
projectFiles().withName('*.service.ts').should().beInFolder('**/services/**');

// Metrics module - Test only service classes
metrics().withName('*.service.ts').lcom().lcom96b().shouldBeBelow(0.7);

// Files module - Test classes in specific folders
projectFiles()
  .inFolder('**/controllers/**')
  .shouldNot()
  .dependOnFiles()
  .inFolder('**/database/**');

// Metrics module - Test classes in specific folders
metrics().inFolder('**/controllers/**').count().methodCount().shouldBeBelow(20);

// Files module - Test classes matching full path patterns
projectFiles().inPath('src/domain/**/*.ts').should().haveNoCycles();

// Metrics module - Test classes matching full path patterns
metrics().inPath('src/domain/**/*.ts').lcom().lcom96a().shouldBeBelow(0.8);
```

### Advanced Pattern Matching

You can combine multiple pattern matching methods for precise targeting across all modules:

```typescript
// Files module - Combine folder and filename patterns
projectFiles()
  .inFolder('**/services/**')
  .withName('*.service.ts')
  .should()
  .haveNoCycles();

// Metrics module - Combine folder and filename patterns
metrics().inFolder('**/services/**').withName('*.service.ts').lcom().lcom96b();

// Files module - Mix pattern matching with dependency rules
projectFiles().inPath('src/api/**').shouldNot().dependOnFiles().inPath('src/database/**');

// Metrics module - Mix pattern matching with class name matching
metrics()
  .inPath('src/api/**')
  .forClassesMatching(/.*Controller/)
  .count()
  .methodCount()
  .shouldBeBelow(15);
```

### Naming Convention Examples

Pattern matching is particularly useful for enforcing naming conventions:

```typescript
// Match camelCase test files
projectFiles()
  .withName(/^[a-z][a-zA-Z]*\.spec\.ts$/)
  .should()
  .beInFolder('**/test/**')
  .check();

// Match interface files (starting with I)
projectFiles()
  .withName(/^I[A-Z][a-zA-Z]*\.ts$/)
  .should()
  .beInFolder('**/interfaces/**')
  .check();

// Match constant files (all uppercase)
projectFiles()
  .withName(/^[A-Z_]+\.ts$/)
  .should()
  .beInFolder('**/constants/**')
  .check();

// Metrics for PascalCase controllers
metrics()
  .withName(/^[A-Z][a-zA-Z]*Controller\.ts$/)
  .lcom()
  .lcom96b()
  .shouldBeBelow(0.5)
  .check();
```

### Complex Pattern Matching Scenarios

Here are more advanced use cases combining different pattern types:

```typescript
// Ensure all TypeScript files in feature folders follow naming conventions
projectFiles()
  .inPath('src/features/**/*.ts')
  .withName(/^[A-Z][a-zA-Z]*\.(service|controller|model)\.ts$/)
  .should()
  .haveNoCycles();

// Test that utility files have low complexity
metrics()
  .inFolder('**/utils/**')
  .withName('*.util.ts')
  .complexity()
  .cyclomaticComplexity()
  .shouldBeBelow(5);

// Ensure test files don't depend on implementation details
projectFiles()
  .withName('*.spec.ts')
  .shouldNot()
  .dependOnFiles()
  .inPath('src/**/internal/**');

// Check cohesion of domain entities
metrics()
  .inPath('src/domain/entities/**/*.ts')
  .withName(/^[A-Z][a-zA-Z]*Entity\.ts$/)
  .lcom()
  .lcom96a()
  .shouldBeBelow(0.6);
```

### Supported Metrics Types

#### LCOM (Lack of Cohesion of Methods)

The LCOM metrics measure how well the methods and fields of a class are connected, indicating the cohesion level of the class. Lower values indicate better cohesion.

```typescript
// LCOM96a (Handerson et al.)
metrics().lcom().lcom96a().shouldBeBelow(0.8);

// LCOM96b (Handerson et al.)
metrics().lcom().lcom96b().shouldBeBelow(0.7);
```

The LCOM96b metric is calculated as:

```
LCOM96b = (m - sum(μ(A))/m)/(1-1/m)
```

Where:

- `m` is the number of methods in the class
- `μ(A)` is the number of methods that access an attribute (field) A

The result is a value between 0 and 1:

- 0: perfect cohesion (all methods access all attributes)
- 1: complete lack of cohesion (each method accesses its own attribute)

#### Count Metrics

Measure various counts within classes:

```typescript
// Method count
metrics().count().methodCount().shouldBeBelow(20);

// Field count
metrics().count().fieldCount().shouldBeBelow(15).;

// Lines of code
metrics().count().linesOfCode().shouldBeBelow(200);
```

#### Distance Metrics

Measure architectural distance metrics:

```typescript
// Abstractness
metrics().distance().abstractness().shouldBeAbove(0.3);

// Instability
metrics().distance().instability().shouldBeBelow(0.8);

// Distance from main sequence
metrics().distance().distanceFromMainSequence().shouldBeBelow(0.5);
```

#### Custom Metrics

Define your own metrics with custom calculation logic:

```typescript
metrics()
  .customMetric(
    'complexityRatio',
    'Ratio of methods to fields',
    (classInfo) => classInfo.methods.length / Math.max(classInfo.fields.length, 1)
  )
  .shouldBeBelow(3.0);
```

## Slices API

The above info regarding filtering (`inFolder()` etc) does not apply to the slices API but only to the files and metrics APIs. the slices API has different a way of doing filtering. See more in the examples or below.

## 🔧 Nx Monorepo Support

ArchUnitTS provides support for Nx monorepos by reading the Nx project graph and making it accessible through the slices API. This allows you to validate architecture rules based on your actual Nx project structure and dependencies.

### Nx Project Slices

The `nxProjectSlices()` function reads your Nx workspace configuration and creates slices based on your Nx projects:

```typescript
import { nxProjectSlices } from 'archunit';
import * as path from 'path';

it('should adhere to Nx project architecture', async () => {
  const rule = nxProjectSlices().should().haveNoCycles();
  await expect(rule).toPassAsync();
});
```

### Nx Project Boundaries

Enforce boundaries between Nx applications and libraries using the project graph:

```typescript
it('should respect Nx project boundaries', async () => {
  // Apps should not depend on other apps
  const rule = nxProjectSlices()
    .matching('apps/admin')
    .shouldNot()
    .dependOnSlices()
    .matching('apps/client');
  await expect(rule).toPassAsync();
});

it('should enforce library type boundaries', async () => {
  // Feature libs should not depend on other feature libs
  const rule = nxProjectSlices()
    .matching('feature-*')
    .shouldNot()
    .dependOnSlices()
    .matching('feature-*');
  await expect(rule).toPassAsync();
});
```

### UML Diagram Validation with Nx

Validate your Nx architecture against PlantUML diagrams:

```typescript
it('should adhere to Nx architecture diagram', async () => {
  const diagramLocation = path.resolve('docs', 'components.puml');

  const rule = nxProjectSlices()
    .ignoringExternalDependencies()
    .should()
    .adhereToDiagramInFile(diagramLocation);

  await expect(rule).toPassAsync();
});

it('should follow inline diagram', async () => {
  const diagram = `
@startuml
component [shared-ui] as UI
component [feature-auth] as Auth
component [feature-dashboard] as Dashboard
component [shared-data-access] as Data

Auth --> UI
Dashboard --> UI
Auth --> Data
Dashboard --> Data
@enduml`;

  const rule = nxProjectSlices().should().adhereToDiagram(diagram);

  await expect(rule).toPassAsync();
});
```

### Nx Project Type Validation

Enforce Nx project categorization and naming conventions:

```typescript
it('should follow Nx project naming patterns', async () => {
  // Feature projects should follow naming convention
  const rule = nxProjectSlices()
    .matching(/^feature-/)
    .should()
    .containSlices()
    .matching(/^feature-[a-z-]+$/);

  await expect(rule).toPassAsync();
});

it('should enforce shared library dependencies', async () => {
  // Shared libs should not depend on feature libs
  const rule = nxProjectSlices()
    .matching('shared-*')
    .shouldNot()
    .dependOnSlices()
    .matching('feature-*');

  await expect(rule).toPassAsync();
});
```

## 📐 UML Diagram Support

ArchUnitTS can validate your architecture against PlantUML diagrams, ensuring your code matches your architectural designs.

### Component Diagrams

Validate component relationships using PlantUML component diagrams:

```typescript
it('should adhere to component architecture', async () => {
  const diagram = `
@startuml
component [UserInterface] as UI
component [BusinessLogic] as BL
component [DataAccess] as DA
component [Database] as DB

UI --> BL
BL --> DA
DA --> DB
@enduml`;

  const rule = projectSlices()
    .definedBy('src/(**)/') // Group by folder structure
    .should()
    .adhereToDiagram(diagram);

  await expect(rule).toPassAsync();
});
```

### Package Diagrams

Enforce package dependencies with UML package diagrams:

```typescript
it('should follow layered architecture diagram', async () => {
  const diagram = `
@startuml
package "Presentation Layer" {
  [Controllers]
  [ViewModels]
}

package "Business Layer" {
  [Services]
  [Domain Models]
}

package "Data Layer" {
  [Repositories]
  [Entities]
}

[Controllers] --> [Services]
[Services] --> [Repositories]
[ViewModels] --> [Domain Models]
@enduml`;

  const rule = projectSlices().definedBy('src/(**)/').should().adhereToDiagram(diagram);

  await expect(rule).toPassAsync();
});
```

### Class Diagrams

Validate class relationships and inheritance hierarchies:

```typescript
it('should match domain model diagram', async () => {
  const diagram = `
@startuml
class User {
  +id: string
  +email: string
  +name: string
}

class Order {
  +id: string
  +userId: string
  +total: number
}

class OrderItem {
  +orderId: string
  +productId: string
  +quantity: number
}

User ||--o{ Order : places
Order ||--o{ OrderItem : contains
@enduml`;

  const rule = projectSlices()
    .definedBy('src/domain/(**)')
    .should()
    .adhereToDiagram(diagram);

  await expect(rule).toPassAsync();
});
```

### Microservices Architecture

Validate microservices boundaries with UML diagrams:

```typescript
it('should respect microservices boundaries', async () => {
  const diagram = `
@startuml
component [UserService] as US
component [OrderService] as OS
component [PaymentService] as PS
component [NotificationService] as NS

US --> OS : getUserOrders()
OS --> PS : processPayment()
OS --> NS : sendNotification()

note right of US : No direct dependencies\nbetween services except\nthrough defined APIs
@enduml`;

  const rule = projectSlices()
    .definedBy('services/(**)/') // Group by service folders
    .should()
    .adhereToDiagram(diagram);

  await expect(rule).toPassAsync();
});
```

### Custom Architecture Diagrams

Define and validate your own architectural patterns:

```typescript
it('should follow hexagonal architecture', async () => {
  const diagram = `
@startuml
hexagon "Application Core" as Core {
  component [Domain]
  component [Use Cases]
}

component [Web API] as Web
component [Database] as DB
component [External Service] as Ext

Web --> Core : HTTP
Core --> DB : Repository
Core --> Ext : Gateway

note top of Core : Business logic isolated\nfrom external concerns
@enduml`;

  const rule = projectSlices().definedBy('src/(**)/').should().adhereToDiagram(diagram);

  await expect(rule).toPassAsync();
});
```

## 📊 Library Comparison

Here's how ArchUnitTS compares to other TypeScript architecture testing libraries:

| Feature                           | **ArchUnitTS**                                    | **ts-arch**           | **dependency-cruiser**        | **arch-unit-ts**   |
| --------------------------------- | ------------------------------------------------- | --------------------- | ----------------------------- | ------------------ |
| **API Stability**                 | ✅ Stable                                         | ✅ Stable             | ✅ Stable CLI/API             | ⚠️ Unstable        |
| **Circular Dependency Detection** | ✅ Supported                                      | ✅ Supported          | ✅ Supported                  | ❌ No              |
| **Layer Dependency Rules**        | ✅ Advanced patterns                              | ✅ Advanced patterns  | ⚠️ Config-driven              | ❌ No              |
| **File Pattern Matching**         | ✅ Glob + Regex                                   | ✅ Glob + Regex       | ⚠️ Regex/config filters       | ❌ Basic           |
| **Custom Rules**                  | ✅ Full support                                   | ❌ No                 | ⚠️ Config rules               | ❌ No              |
| **Code Metrics**                  | ✅ Comprehensive                                  | ❌ No                 | ❌ No                         | ❌ No              |
| **Empty Test Detection**          | ✅ Fails by default (configurable)                | ❌ No                 | ❌ No test concept            | ❌ No              |
| **Debug Logging**                 | ✅ Optional (off by default)                      | ❌ No                 | ⚠️ CLI progress               | ❌ No              |
| **LCOM Cohesion Analysis**        | ✅ Multiple algorithms                            | ❌ No                 | ❌ No                         | ❌ No              |
| **Distance Metrics**              | ✅ Coupling & abstraction                         | ❌ No                 | ⚠️ Dependency metrics         | ❌ No              |
| **UML Diagram Validation**        | ✅ Supported                                      | ✅ Supported          | ❌ No                         | ❌ No              |
| **Architecture Slicing**          | ✅ Supported                                      | ✅ Supported          | ⚠️ Graph filtering            | ❌ No              |
| **Testing Framework Integration** | ✅ Universal (Jest, Vitest, Jasmine, Mocha, etc.) | ⚠️ Jest only          | ❌ CLI/API, no matcher        | ⚠️ Basic           |
| **Dependency Graph Reports**      | ✅ DOT, Mermaid, D2, CSV, JSON, HTML              | ❌ No                 | ✅ Extensive CLI reports      | ❌ No              |
| **HTML Report Generation**        | ✅ Rich dashboards                                | ❌ No                 | ⚠️ Dependency reports         | ❌ No              |
| **JUnit XML Reports**             | ✅ One test case per architecture rule            | ❌ No                 | ❌ No                         | ❌ No              |
| **TypeScript AST Analysis**       | ✅ Deep analysis                                  | ⚠️ Basic              | ⚠️ Dependency-focused         | ⚠️ Basic           |
| **Performance Optimization**      | ✅ Caching + parallel                             | ⚠️ Basic              | ⚠️ CLI caching/filtering      | ❌ No              |
| **Error Messages**                | ✅ Detailed + clickable                           | ⚠️ Basic              | ⚠️ CLI/CI reports             | ⚠️ Basic           |
| **Documentation**                 | ✅ Comprehensive                                  | ⚠️ Basic              | ✅ Comprehensive              | ⚠️ Minimal         |
| **Community Support**             | ✅ Active maintenance                             | ⚠️ Infrequent | ✅ Active maintenance         | ❌ Inactive        |

As you see in the table, there are some features that are only supported by us. Here is a brief highlight of those that we believe are the most critical of them:

- **Empty Test Protection**: This one is extremely important. Let's say you define architectural boundaries that shall not be crossed - but you have a typo in the path to some folder. **Your test will just pass with other libraries!** They will _'check the rule'_ on _0 files_ and the test _'passes'_. ArchUnitTS detects this, we call it an _empty test_, and your test fails. This is the default behvaior, you can customize it to allow empty tests if you want to.

- **Testing framework support**: ArchUnitTS works with any testing framework, plus we have special syntax extensions for Jest, Vitest and Jasmine. Other libraries such as ts-arch only have special support for Jest, or no special support at all.

- **Logging**: We have great support for logs and different log levels. This can help to understand what files are being analyzed and why tests pass/fail. Other libraries have no logging support at all.

- **Code Metrics**: Metrics such as cohesion, coupling metrics, distance from main sequence, and even custom metrics provide important insights into any projects code. ArchUnitTS is the only library with code metrics support.

- **Intelligent Error Messages**: Our error messages contain clickable file paths and detailed violation descriptions. Again, other libraries do not have this.

- **Custom rules**: ArchUnitTS is the only library that allows you to define custom rules and custom metrics.

- **HTML Reports**: We support auto generated dashboards with charts and detailed breakdowns. Other libraries do not.

### ArchUnitTS vs Linters (ESLint plugins)

Many developers wonder how ArchUnitTS compares to linter plugins like `eslint-plugin-import`. While both can validate dependencies between modules, **ArchUnitTS goes far beyond what linter plugins offer**:

**What ArchUnitTS provides that linters don't:**

- **Code Metrics Analysis**: LCOM (cohesion) metrics, cyclomatic complexity, coupling factor, abstractness, instability, distance from main sequence, and custom metrics
- **Architecture Slices and Layers**: UML diagram validation, slice-to-slice dependency rules, multi-layer architecture validation
- **Nx Monorepo Support**: Built-in validation against Nx project graphs, boundaries, and naming conventions
- **HTML Report Generation**: Rich dashboards with charts and comprehensive architecture analysis reports
- **JUnit XML Reports**: Publish each architecture rule as a CI test case for GitLab, Jenkins, Azure DevOps, and GitHub
- **Empty Test Protection**: Fails by default when no files match patterns (prevents false positives from typos)
- **Custom Architecture Rules**: Define completely custom rules with arbitrary validation logic
- **Test Framework Integration**: Works with ANY testing framework (Jest, Vitest, Jasmine, Mocha, etc.) with special async matchers
- **Advanced Logging**: Multiple log levels, file logging for CI/CD, detailed violation tracking with timestamps
- **Class-Level Analysis**: Analyze class structures, methods, fields, and cohesion - not just module imports
- **Circular Dependency Detection with Context**: More granular control and better reporting than linter cycle detection

**When to use linters:**

Linters like `eslint-plugin-import` excel at:
- **Real-time feedback** while coding
- **Auto-fixing** certain issues automatically
- **Simpler setup** with just ESLint configuration

**The Bottom Line:**

Use **eslint-plugin-import** if you want immediate feedback on import/export issues while coding. Use **ArchUnitTS** if you want comprehensive architecture testing, metrics analysis, declarative rules, and enforcing architectural boundaries as part of your test suite and CI/CD pipeline.

## 📢 Informative Error Messages

When a rule fails, the message says which rule failed, why it exists and where each violation is, as `file:line:col`:

```
Architecture rule failed with 2 violations

Rule:     files in folder 'src/presentation/**' should not depend on files in folder 'src/database/**'
Because:  the presentation layer reaches the database only through services
Compiled: 'src/presentation/**' = /^(?:src\/presentation(?:\/(?!\.)(?:(?:(?!(?:^|\/)\.).)*?)|$))$/
          'src/database/**' = /^(?:src\/database(?:\/(?!\.)(?:(?:(?!(?:^|\/)\.).)*?)|$))$/

1. src/presentation/orders.ts:1:1 → src/database/db.ts   import '../database/db'
2. src/presentation/users.ts:2:1 → src/database/users.ts   import type '../database/users'

Architecture rules record deliberate design decisions, so usually the right fix is to change the code. Edit, skip or loosen this rule only if your task includes that, or if you are sure the rule itself is wrong or outdated. Changing or working around a rule just to make the tests pass or to get unblocked is never the right fix.
```

Patterns appear as you wrote them. `Compiled:` shows the regular expressions your globs were compiled to, which helps when a pattern does not match what you expect.

Colors are used only when the output goes to a terminal. `NO_COLOR` turns them off, `FORCE_COLOR` turns them on (`FORCE_COLOR=0` turns them off), and `CI=true` turns them off. Logs and coding agents therefore get plain text.

https://github.com/user-attachments/assets/04b26afb-53e9-4507-ba24-c8308b3a7922

_Click on file paths to jump directly to the issue in your IDE._

## 📝 Debug Logging & Configuration

We support logging to help you understand what files are being analyzed and troubleshoot test failures. Logging is disabled by default to keep test output clean.

### Enabling Debug Logging

```typescript
it('should respect layered architecture', async () => {
  const rule = projectFiles()
    .inFolder('src/presentation/**')
    .shouldNot()
    .dependOnFiles()
    .inFolder('src/database');

  const options = {
    logging: {
      enabled: true,
      level: 'debug', // 'error' | 'warn' | 'info' | 'debug'
    },
  };

  await expect(rule).toPassAsync(options);
});
```

### Sample Debug Output

When debug logging is enabled, you'll see detailed information about the analysis:

```
[2025-06-02T12:08:26.355Z] [INFO] Starting architecture rule check: Dependency check: patterns [(^|.*/)src/database/.*]
[2025-06-02T12:08:26.445Z] [DEBUG] Analyzing 12 files in 'src/presentation' folder
[2025-06-02T12:08:26.456Z] [DEBUG] Found file: src/presentation/controllers/UserController.ts
[2025-06-02T12:08:26.467Z] [DEBUG] Found file: src/presentation/views/UserView.tsx
[2025-06-02T12:08:26.478Z] [DEBUG] Checking dependencies against 'src/database' pattern
[2025-06-02T12:08:26.489Z] [DEBUG] Violation detected: src/presentation/controllers/UserController.ts depends on src/database/UserRepository.ts
[2025-06-02T12:08:26.772Z] [WARN] Completed architecture rule check: Dependency check: patterns [(^|.*/)src/database/.*] (1 violations)
```

### File Logging for CI/CD Integration (Beta)

ArchUnitTS supports writing logs to files, making it super easy to integrate into CI pipelines and save logs as artifacts for debugging purposes. This is particularly useful for analyzing test failures in production environments.

**This feature is in beta**. Note that if your testing framework runs tests in parallel, like Jest does for example, the log file may look confusing for large test suites.

#### Basic File Logging

```typescript
// Write logs to a specific file
const options = {
  logging: {
    enabled: true,
    level: 'debug',
    logFile: true,
  },
};

await expect(rule).toPassAsync(options);
```

#### Easy CI Integration

```typescript
// Automatically generates timestamped log files in ./logs/
const options = {
  logging: {
    enabled: true,
    level: 'info',
    logFile: true, // Creates logs/archunit-YYYY-MM-DD_HH-MM-SS.log
  },
};

await expect(rule).toPassAsync(options);
```

When `logFile: true`, ArchUnitTS automatically:

- Creates a `logs/` directory if it doesn't exist
- Generates timestamped log files like `archunit-2025-06-06_14-30-45.log`
- Includes session headers with start times
- Formats all log messages with timestamps and log levels

#### CI Pipeline Integration Example

This makes it incredibly easy to save logs as CI artifacts for debugging:

```yaml
# GitHub Actions example
- name: Run Architecture Tests
  run: npm test

- name: Upload Test Logs
  if: always()
  uses: actions/upload-artifact@v3
  with:
    name: architecture-test-logs
    path: logs/
```

```yaml
# GitLab CI example
test:
  script:
    - npm test
  artifacts:
    when: always
    paths:
      - logs/
    expire_in: 1 week
```

## 🏈 Architecture Fitness Functions

The features of ArchUnitTS can very well be used as architectural fitness functions. See [here](https://www.thoughtworks.com/en-de/insights/articles/fitness-function-driven-development) for more information about that topic.

## 🔲 Core Modules

ArchUnitTS has the following core modules.

| Module      | Description                          | Status       | Links                                                                            |
| ----------- | ------------------------------------ | ------------ | -------------------------------------------------------------------------------- |
| **Files**   | File and folder based rules          | Stable       | [`src/files/`](src/files/) • [README](src/files/README.md)                       |
| **Metrics** | Code quality metrics                 | Stable       | [`src/metrics/`](src/metrics/) • [README](src/metrics/README.md)                 |
| **Slices**  | Architecture slicing                 | Stable       | [`src/slices/`](src/slices/) • [README](src/slices/README.md)                    |
| **Graph**   | Dependency graph reports and queries | Experimental | [`src/graph/`](src/graph/)                                                       |
| **Testing** | Universal test framework integration | Stable       | [`src/testing/`](src/testing/) • [README](src/testing/README.md)                 |
| **Common**  | Shared utilities                     | Stable       | [`src/common/`](src/common/)                                                     |
| **Reports** | HTML dashboards, dependency graphs, and JUnit XML | Experimental | [JUnit](src/reporting/README.md) • [Metrics HTML](src/metrics/fluentapi/export-utils.ts) • [Graphs](src/graph/) |

## 🕵️ Technical Deep Dive

How does ArchUnitTS work under the hood? See [here](info/TECHNICAL.md) for a deep dive!

### ArchUnitTS uses ArchUnitTS

We used ourselves to ensure the architectural rules for this repository 😎

## 🦊 Contributing

We highly appreciate contributions. We use GitHub Flow, meaning that we use feature branches, similar to GitFlow, but with proper CI and CD. As soon as something is merged or pushed to `main` it gets deployed (docs are updated and the package is published to npm). Versioning is automated via [Conventional Commits](https://www.conventionalcommits.org/) — use `fix:` for patches, `feat:` for minor releases, and `feat!:` or `BREAKING CHANGE:` for major releases. See more in [Contributing](CONTRIBUTING.md). See also our _'[Backlog](TODO.md)'_.

## ℹ️ FAQ

**Q: How do I show architecture rules in GitLab, Jenkins, or Azure DevOps?**

Call `junitReport()`, add each rule with a name, and export `reports/archunit-junit.xml`. Point the pipeline's JUnit report setting at that file. Each rule appears as its own test.

**Q: What TypeScript/JavaScript testing frameworks are supported?**

ArchUnitTS works with Jest, Jasmine, Vitest, Mocha, and any other testing framework. We have added special syntax support for Jest, Jasmine and Vitest, namely `toPassAsync` but, as said, ArchUnitTS works with any existing testing framework.

**Q: Can I use ArchUnitTS with JavaScript projects?**

Yes! While ArchUnitTS is built for TypeScript, it works with JavaScript projects too. You'll get the most benefit with TypeScript due to better static analysis capabilities.

**Q: Does ArchUnitTS see dependencies between the packages of a monorepo?**

Yes, for npm, pnpm and yarn workspaces whose packages are part of the tsconfig you check. An import by package name, such as `import { db } from '@acme/db'`, resolves to that package's files, even though the package manager links it through `node_modules`. These files belong to the project like any other, so dependency, cycle and slice rules see the import, for example `projectSlices().definedBy('packages/(**)/')`. In ArchUnitTS 2.x, such imports counted as external, and cycle and slice rules ignored them.

The import resolves as TypeScript resolves it: to the file that `types`, `main` or `exports` in the package's `package.json` names. When that is the build output, such as `dist/index.d.ts`, the dependency points to that file, so a rule about `packages/db/src/**` does not see it, and before the build nothing resolves and no rule sees the import. To check the source files, map the package to its source with `paths` in the tsconfig you check (`"@acme/db": ["packages/db/src/index.ts"]`), or let `types` name the source.

**Q: How do I handle false positives in architecture rules?**

Use the filtering and targeting capabilities to exclude specific files or patterns. You can filter by file paths, class names, or custom predicates to fine-tune your rules.

**Q: Does ArchUnitTS work on large codebases?**

Yes. The dependency graph of vscode's `src` folder (12,000 files, 173,000 dependencies) is extracted in about 10 seconds with Node's default memory limit, and checking a rule against it then takes well under a second. The graph is cached for the rest of the test run. Jest loads every test file with a fresh module registry, though, so every test file extracts the graph again: put the architecture rules of a project in one test file.

**Q: What's the difference between file-based and class-based rules?**

File-based rules analyze import relationships between files, while class-based rules examine dependencies between classes and their members. Choose based on your architecture validation needs.

## 📅 Plans

We want to extract a core engine and provide the same functionality not just for TypeScript, but also languages like Python, Go and more. 

Furthermore, we are planning to develop an LLM-based architecture testing library. For more info on that concept, please read [this](https://lukasniessen.com/blog/155-fitness-functions-guide/#llms-for-fuzzy-fitness-functions).

## 🐣 Origin Story

While working as a consultant on an Express backend project, I needed to implement architectural fitness functions similar to how one can do it with ArchUnit. Finding no good TypeScript library for this purpose, I decided to build ArchUnitTS. With the rise of LLMs and AI integration in companies, enforcing architectural boundaries and QA in general has become more critical than ever.

## 💟 Community

### Maintainers

• **[LukasNiessen](https://github.com/LukasNiessen)** - Creator and main maintainer

• **[janMagnusHeimann](https://github.com/janMagnusHeimann)** - Maintainer

• **[TristanKruse](https://github.com/TristanKruse)** - Maintainer

### Contributors

<a href="https://github.com/LukasNiessen/ArchUnitTS/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=LukasNiessen/ArchUnitTS&max=1000&contributors=10" />
</a>

### Questions

Found a bug? Want to discuss features?

- Submit an [issue on GitHub](https://github.com/LukasNiessen/ArchUnitTS/issues/new/choose)
- Join our [GitHub Discussions](https://github.com//LukasNiessen/ArchUnitTS/discussions)
- Questions? Post on [Stack Overflow](https://stackoverflow.com/questions/tagged/ArchUnitTS) with the ArchUnitTS tag
- Leave a comment or thoughts on our [X account](https://x.com/ArchUnitTS)
- Visit our [documentation](https://lukasniessen.github.io/ArchUnitTS/)

If ArchUnitTS helps your project, please consider:

- Starring the repository 💚
- Suggesting new features 💭
- Contributing code or documentation ⌨️

### Star History

[![Star History Chart](https://star-history.dera.page/svg?repos=LukasNiessen/ArchUnitTS&type=Date)](https://star-history.dera.page/#LukasNiessen/ArchUnitTS&Date)

## 📄 License

This project is under the **MIT** license.

---

<p align="center">
  <a href="#top"><strong>Go Back to Top</strong></a>
</p>

---

## Post Scriptum

### Special Note on Cycle-Free Checks

A cycle rule is an empty test when no file matches its patterns. A file counts even when none of its dependencies stays inside the selection: folder A contains one file that only depends on folder B, so `.inFolder('A/**').should().haveNoCycles()` finds no cycle in A and passes. A typo such as `.inFolder('AA/**')` fails. In ArchUnitTS 2.x, cycle rules failed as empty tests only when the project had no files at all, so a typo in the folder passed.
