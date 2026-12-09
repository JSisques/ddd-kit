import base from '@jsisques/eslint-config';
import { ddd } from '@jsisques/eslint-config/ddd';

export default [
  { ignores: ['dist/', 'coverage/'] },
  ...base,
  ...ddd({ layout: 'library', drivingLayer: ['transport', 'presentation'] }),
  {
    // Rules that do not fit this kit yet. Re-enable each one once its cause is fixed.
    rules: {
      // Does not resolve NodeNext `./x.js` imports to `./x.ts`, so every relative import is reported.
      // https://github.com/JSisques/eslint-config/issues/23
      'project-structure/independent-modules': 'off',
      // Describes an application's artifacts (`aggregates/<name>/<name>.aggregate.ts`), not the base
      // classes this kit ships (`aggregate-root/`, `querying/`, `value-objects/value-object.ts`).
      'project-structure/folder-structure': 'off',
      // Targets application aggregates; the kit's value objects, exceptions and events take
      // `(value, options)` or a metadata envelope by design.
      'jsisques/props-constructor': 'off',
      // Forbids exported constants, which the kit uses for closed value sets
      // (`FILTER_OPERATORS`, `SORT_DIRECTIONS`). https://github.com/JSisques/eslint-config/issues/24
      'project-structure/file-composition': 'off',
    },
  },
];
