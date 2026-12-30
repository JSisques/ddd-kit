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
    // `DomainEvent` takes `(metadata, data)`, so an aggregate and an event store build any event in
    // the same way (ADR-0038).
    propsRuleIgnores: ['src/domain/value-objects/**', 'src/domain/events/domain-event.ts'],
  }),
];