// Auto-setup testing frameworks
import './src/testing/setup';

// Core functionality exports
export * from './src/slices';
export * from './src/files';
export * from './src/metrics';
export * from './src/graph';
export * from './src/reporting';

// Graph extraction and debugging
export { extractGraph, clearGraphCache } from './src/common/extraction';

// Testing framework integrations
export * from './src/testing';

// Common utilities
export * from './src/common';
