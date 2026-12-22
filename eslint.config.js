import base from '@jsisques/eslint-config';
import { ddd } from '@jsisques/eslint-config/ddd';

export default [
  { ignores: ['dist/', 'coverage/'] },
  // Since 0.3.0 the entry points are functions: call `base()` instead of spreading it.
  ...base(),
  ...ddd({
    layout: 'library',
    drivingLayer: ['transport', 'presentation'],
    // The kit ships base/value classes whose constructors take `(value, options)` by design
    // (value objects and their exceptions). `propsRuleIgnores` (0.4.0) exempts exactly those
    // files from `jsisques/props-constructor` (DDD-8), keeping the rule active everywhere else.
    // Verified against 0.4.0: every DDD-8 finding is under `src/domain/value-objects/` (the only
    // props-kind folder the kit populates besides `events/`, which already passes).
    propsRuleIgnores: ['src/domain/value-objects/**'],
  }),
  {
    // Rules that do not fit this kit. Re-enable each one once its cause is fixed.
    rules: {
      // Forbids exported constants, which the kit uses for closed value sets
      // (`FILTER_OPERATORS`, `SORT_DIRECTIONS`). 0.3.0 relaxed `.constants.ts` files
      // (https://github.com/JSisques/eslint-config/issues/24), but this kit exports those
      // sets from regular modules, so the rule stays off until that changes.
      'project-structure/file-composition': 'off',
    },
  },
  {
    // `src/mcp` and `src/graphql` are top-level adapter entry points backed by optional peer
    // dependencies (`@modelcontextprotocol/sdk`, `graphql`) and shipped as the public subpaths
    // `./mcp` and `./graphql`. The 0.4.0 library layout allows only the five layer folders at the
    // `src/` top level and `ddd()` has no option to declare extra entry points; relocating these
    // folders would break the public API. So `folder-structure` is scoped off for just these two
    // folders and stays active for every other path. Drop this override if eslint-config grows an
    // adapters/entry-points folder concept for the library layout.
    files: ['src/mcp/**', 'src/graphql/**'],
    rules: { 'project-structure/folder-structure': 'off' },
  },
];