// Export the ImportKind enum
export enum ImportKind {
	DEFAULT = 'default',
	NAMED = 'named',
	NAMESPACE = 'namespace',
	TYPE = 'type',
	VALUE = 'value',
	/** `export { x } from './x'`, `export * from './x'` — a barrel forwarding another module */
	RE_EXPORT = 're-export',
	/** `import('./x')` — a lazy import that is resolved at runtime */
	DYNAMIC = 'dynamic',
	/** `require('./x')` or `import x = require('./x')` — a CommonJS import */
	REQUIRE = 'require',
}
