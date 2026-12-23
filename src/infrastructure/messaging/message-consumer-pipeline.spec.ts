import { describe, expect, it, vi } from 'vitest';

import { generateIntegrationEvent } from '../../application/events/integration-event.js';
import type { IDeadLetterQueue } from '../../application/messages/dead-letter-queue.js';
import type { IInbox } from '../../application/messages/inbox.js';
import type { IMessageConsumer, MessageHandler } from '../../application/messages/message-consumer.js';
import { MessageInProgressException } from '../../application/messages/message-in-progress.exception.js';
import { InMemoryDeadLetterQueue } from './in-memory-dead-letter-queue.js';
import { InMemoryInbox } from './in-memory-inbox.js';
import { InMemoryMessageConsumer } from './in-memory-message-consumer.js';
import { MessageConsumerPipeline } from './message-consumer-pipeline.js';
import { RetryPolicy, type IRetryPolicyOptions } from './retry-policy.js';

const EVENT = generateIntegrationEvent({
  name: 'ORDER_PLACED',
  occurredAt: new Date('2026-01-01T00:00:00Z'),
  payload: { orderId: 'order-1' },
});

function retryPolicy(options: Partial<IRetryPolicyOptions> = {}): RetryPolicy {
  return new RetryPolicy({ maxAttempts: 3, baseDelayMs: 1, maxDelayMs: 1, sleep: async () => {}, ...options });
}

/** A pipeline over in-memory adapters whose `ORDER_PLACED` handler is `handler`. */
function pipelineWith(
  handler: MessageHandler,
  { inbox = new InMemoryInbox(), deadLetterQueue = new InMemoryDeadLetterQueue(), policy = retryPolicy() }: {
    inbox?: IInbox;
    deadLetterQueue?: IDeadLetterQueue;
    policy?: RetryPolicy;
  } = {},
): IMessageConsumer {
  const pipeline = new MessageConsumerPipeline(new InMemoryMessageConsumer(), inbox, policy, deadLetterQueue);
  pipeline.register(EVENT.name, handler);
  return pipeline;
}

describe('MessageConsumerPipeline', () => {
  it('delivers an event once and drops the redelivery', async () => {
    const handler = vi.fn();
    const pipeline = pipelineWith(handler);

    await pipeline.deliver(EVENT);
    await pipeline.deliver(EVENT);

    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith(EVENT);
  });

  it('retries a failing handler, and a recovered event is processed and not dead lettered', async () => {
    const deadLetterQueue = new InMemoryDeadLetterQueue();
    const inbox = new InMemoryInbox();
    const handler = vi.fn().mockRejectedValueOnce(new Error('transient'));

    await pipelineWith(handler, { inbox, deadLetterQueue }).deliver(EVENT);

    expect(handler).toHaveBeenCalledTimes(2);
    expect(await deadLetterQueue.readAll()).toEqual([]);
    expect(await inbox.claim(EVENT.eventId)).toEqual({ status: 'processed' });
  });

  it('dead letters the event with its last error when the attempts run out, and resolves', async () => {
    const deadLetterQueue = new InMemoryDeadLetterQueue();
    const last = new Error('third');
    const handler = vi
      .fn()
      .mockRejectedValueOnce(new Error('first'))
      .mockRejectedValueOnce(new Error('second'))
      .mockRejectedValueOnce(last);

    await expect(pipelineWith(handler, { deadLetterQueue }).deliver(EVENT)).resolves.toBeUndefined();

    const entries = await deadLetterQueue.readAll();
    expect(entries).toMatchObject([{ event: EVENT, attempts: 3 }]);
    expect(entries[0]?.lastError).toBe(last);
  });

  it('dead letters at the first attempt an error the policy does not retry', async () => {
    const deadLetterQueue = new InMemoryDeadLetterQueue();
    const handler = vi.fn().mockRejectedValue(new Error('invalid'));

    await pipelineWith(handler, { deadLetterQueue, policy: retryPolicy({ shouldRetry: () => false }) }).deliver(EVENT);

    expect(handler).toHaveBeenCalledTimes(1);
    expect(await deadLetterQueue.readAll()).toMatchObject([{ attempts: 1 }]);
  });

  it('runs the handler again when a dead lettered event is replayed', async () => {
    const deadLetterQueue = new InMemoryDeadLetterQueue();
    let isBroken = true;
    const handler = vi.fn(async () => {
      if (isBroken) throw new Error('bug');
    });
    const pipeline = pipelineWith(handler, { deadLetterQueue, policy: retryPolicy({ maxAttempts: 1 }) });
    await pipeline.deliver(EVENT);
    isBroken = false;

    const [entry] = await deadLetterQueue.readAll();
    await pipeline.deliver(entry!.event);

    expect(handler).toHaveBeenCalledTimes(2);
    expect(await deadLetterQueue.readAll()).toHaveLength(1);
  });

  it('rejects with both errors and releases the event when the dead letter cannot be recorded', async () => {
    const failure = new Error('handler failed');
    const queueFailure = new Error('queue down');
    const deadLetterQueue: IDeadLetterQueue = {
      record: async () => {
        throw queueFailure;
      },
      readAll: async () => [],
      remove: async () => {},
    };
    const inbox = new InMemoryInbox();
    const pipeline = pipelineWith(vi.fn().mockRejectedValue(failure), { inbox, deadLetterQueue });

    const error: unknown = await pipeline.deliver(EVENT).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(AggregateError);
    expect((error as AggregateError).errors).toEqual([failure, queueFailure]);
    expect(await inbox.claim(EVENT.eventId)).toEqual({ status: 'claimed', token: expect.any(String) });
  });

  it('reports a failed release and still resolves once the event is dead lettered', async () => {
    const releaseFailure = new Error('release failed');
    const inbox = new InMemoryInbox();
    vi.spyOn(inbox, 'release').mockRejectedValue(releaseFailure);
    const deadLetterQueue = new InMemoryDeadLetterQueue();
    const onReleaseError = vi.fn();
    const consumer = new InMemoryMessageConsumer();
    const pipeline = new MessageConsumerPipeline(consumer, inbox, retryPolicy(), deadLetterQueue, { onReleaseError });
    pipeline.register(EVENT.name, vi.fn().mockRejectedValue(new Error('handler failed')));

    await expect(pipeline.deliver(EVENT)).resolves.toBeUndefined();

    expect(onReleaseError.mock.calls).toEqual([[releaseFailure, EVENT.eventId]]);
    expect(await deadLetterQueue.readAll()).toHaveLength(1);
  });

  it.each(['claim', 'complete'] as const)(
    'rejects with the error of the inbox and does not dead letter the event when %s fails',
    async (step) => {
      const failure = new Error('inbox down');
      const inbox = new InMemoryInbox();
      vi.spyOn(inbox, step).mockRejectedValue(failure);
      const deadLetterQueue = new InMemoryDeadLetterQueue();
      const handler = vi.fn();

      await expect(pipelineWith(handler, { inbox, deadLetterQueue }).deliver(EVENT)).rejects.toBe(failure);

      expect(handler).toHaveBeenCalledTimes(step === 'claim' ? 0 : 1);
      expect(await deadLetterQueue.readAll()).toEqual([]);
    },
  );

  it('rejects a concurrent duplicate without retrying or dead lettering it', async () => {
    const deadLetterQueue = new InMemoryDeadLetterQueue();
    const handler = vi.fn(async () => {});
    const pipeline = pipelineWith(handler, { deadLetterQueue });

    const [first, second] = await Promise.allSettled([pipeline.deliver(EVENT), pipeline.deliver(EVENT)]);

    expect(first.status).toBe('fulfilled');
    expect(second).toMatchObject({ status: 'rejected', reason: { code: MessageInProgressException.CODE } });
    expect(handler).toHaveBeenCalledTimes(1);
    expect(await deadLetterQueue.readAll()).toEqual([]);
  });
});
