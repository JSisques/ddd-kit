import { describe, expect, it } from 'vitest';

import { MessageRejectedException } from './message-rejected.exception.js';

describe('MessageRejectedException', () => {
  it('carries its code, the reason and the original failure', () => {
    const cause = new Error('413');

    const error = new MessageRejectedException('too large', cause);

    expect(error.code).toBe('MESSAGE_REJECTED');
    expect(error.message).toBe('Message rejected: too large');
    expect(error.cause).toBe(cause);
  });
});
