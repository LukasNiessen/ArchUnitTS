# JUnit Reports in ArchUnitTS

`junitReport()` runs architecture rules and writes a JUnit XML file. GitLab, Jenkins, Azure DevOps, and GitHub can show each rule as a test.

Each rule you register becomes one `<testcase>`:

- no violations: the test case passes
- one or more violations: the test case has a `<failure>` of type `ArchitectureViolation`
- `check()` throws: the test case has an `<error>`, and the remaining rules still run

The failure text is the same violation summary used by `toPassAsync()`, with terminal color codes removed.

## Usage

```typescript
import { junitReport, projectFiles } from 'archunit';

const report = await junitReport({
  name: 'Architecture',
  classname: 'archunit.rules',
  outputPath: 'reports/archunit-junit.xml',
  checkOptions: { allowEmptyTests: false },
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
  .add(
    'services are free of cycles',
    projectFiles().inFolder('src/services/**').should().haveNoCycles()
  )
  .export();
```

`export()` creates missing parent directories and returns the counts:

```typescript
report.tests; // number of rules
report.failures; // rules with violations
report.errors; // rules whose check threw
report.outputPath; // written file
report.xml; // the JUnit document
```

`toXml()` returns the document and does not write a file. `run()` returns the same summary, also without writing a file.

Set `failOnViolation: true` when this report is the test. The XML file is written first, then the call throws if any rule failed or errored.

## Options

| Option            | Default         | Purpose                                                     |
| ----------------- | --------------- | ----------------------------------------------------------- |
| `name`            | `ArchUnitTS`    | `<testsuites>` and `<testsuite>` name                       |
| `classname`       | `archunit`      | JUnit classname when a rule does not set one                |
| `outputPath`      | none            | File used by `export()` when no path is passed              |
| `checkOptions`    | none            | Forwarded to every `check()` call                           |
| `timestamp`       | time of the run | `timestamp` attribute on the test suite                     |
| `failOnViolation` | `false`         | Throw after the file is written when a rule fails or errors |

The third argument of `add(name, rule, classname)` overrides `classname` for that rule. The rule name is the test case name, so keep it stable. Renaming a rule renames the test in CI history.

## CI

GitLab:

```yaml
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

Jenkins and Azure DevOps use their JUnit test-report publishers with the same file. On GitHub Actions, upload `reports/` with `actions/upload-artifact`.

HTML metrics dashboards and dependency graph reports are separate exports. They are described in the [project README](../../README.md#reports).
