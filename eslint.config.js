import base from '@jsisques/eslint-config';

// ddd() targets applications (src/contexts, src/shared, src/core) with a single driving layer.
// This kit keeps its five layers at the src/ root, so tests/architecture/layers.spec.ts
// enforces the dependency rule instead.
export default [{ ignores: ['dist/', 'coverage/'] }, ...base];
