// Export the ImportKind enum
export enum ImportKind {
	DEFAULT = 'default',
	NAMED = 'named',
	NAMESPACE = 'namespace',
	TYPE = 'type',
	VALUE = 'value',
	/**
	 * `export { x } from './x'`, `export * from './x'` — a barrel forwarding another
	 * module. Only reported with the `extendedDependencies` option.
	 */
	RE_EXPORT = 're-export',
	/**
	 * `import('./x')` — a lazy import that is resolved at runtime. Only reported with the
	 * `extendedDependencies` option.
	 */
	DYNAMIC = 'dynamic',
	/**
	 * `require('./x')` or `import x = require('./x')` — a CommonJS import. Only reported
	 * with the `extendedDependencies` option; by default neither is a dependency.
	 */
	REQUIRE = 'require',
}
