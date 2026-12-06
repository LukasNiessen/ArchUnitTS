import legacy = require('../db/legacy');

export const viaImportEquals = (): string => legacy.legacyQuery();
