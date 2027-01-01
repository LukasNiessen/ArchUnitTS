// Export the ImportKind enum
export enum ImportKind {
	DEFAULT = 'default',
	NAMED = 'named',
	NAMESPACE = 'namespace',
	TYPE = 'type',
	VALUE = 'value',
	/**
	 * `export { x } from './x'`, `export * from './x'` — a barrel forwarding another
	 * module. Not reported with `extendedDependencies: false`.
	 */
	RE_EXPORT = 're-export',
	/**
	 * `import('./x')` — a lazy import that is resolved at runtime. Not reported with
	 * `extendedDependencies: false`.
	 */
	DYNAMIC = 'dynamic',
	/**
	 * `require('./x')` or `import x = require('./x')` — a CommonJS import. Not reported
	 * with `extendedDependencies: false`.
	 */
	REQUIRE = 'require',
}
