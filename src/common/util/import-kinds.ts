// Export the ImportKind enum
export enum ImportKind {
	DEFAULT = 'default',
	NAMED = 'named',
	NAMESPACE = 'namespace',
	TYPE = 'type',
	VALUE = 'value',
	/** `export … from './x'`: the file re-exports another module (barrel files). */
	RE_EXPORT = 're-export',
	/** `import('./x')`: the module is loaded lazily at runtime. */
	DYNAMIC = 'dynamic',
	/** `require('./x')` or `import x = require('./x')`: CommonJS-style import. */
	REQUIRE = 'require',
}
