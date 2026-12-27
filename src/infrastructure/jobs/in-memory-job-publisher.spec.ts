import { describe, expect, expectTypeOf, it } from 'vitest';

import type { IJobContract } from '../../application/jobs/job-contract.js';
import type { IJobHandler } from '../../application/jobs/job-handler.js';
import { JobNotPublishedException } from '../../application/jobs/job-not-published.exception.js';
import type { IJobPublisher } from '../../application/jobs/job-publisher.js';
import type { IStandardSchemaV1, StandardOutput } from '../../application/validation/standard-schema.js';
import { InMemoryJobPublisher } from './in-memory-job-publisher.js';

interface IInvoiceData {
  orderId: string;
}

const invoiceSchema: IStandardSchemaV1<unknown, IInvoiceData> = {
  '~standard': { version: 1, vendor: 'test', validate: (value) => ({ value: value as IInvoiceData }) },
};

const sendInvoice = { queue: 'billing', name: 'SEND_INVOICE', data: invoiceSchema } satisfies IJobContract;

const job = (id: string) => ({ id, data: { orderId: `order-${id}` } });

describe('InMemoryJobPublisher', () => {
  it('gives the published jobs in order, with the queue and the name of their contract', async () => {
    const publisher = new InMemoryJobPublisher();

    await publisher.publish(sendInvoice, job('1'));
    await publisher.publish({ ...sendInvoice, name: 'CANCEL_INVOICE' }, job('2'));

    expect(publisher.published).toEqual([
      { queue: 'billing', name: 'SEND_INVOICE', id: '1', data: { orderId: 'order-1' } },
      { queue: 'billing', name: 'CANCEL_INVOICE', id: '2', data: { orderId: 'order-2' } },
    ]);
  });

  it('gives a snapshot that later publications do not change', async () => {
    const publisher = new InMemoryJobPublisher();
    const before = publisher.published;

    await publisher.publish(sendInvoice, job('1'));

    expect(before).toEqual([]);
  });

  it('fails every publication after failWith, and keeps only the earlier jobs', async () => {
    const publisher = new InMemoryJobPublisher();
    const cause = new Error('connection refused');
    await publisher.publish(sendInvoice, job('1'));

    publisher.failWith(cause);

    for (const id of ['2', '3']) {
      const error: unknown = await publisher.publish(sendInvoice, job(id)).catch((failure: unknown) => failure);
      expect(error).toBeInstanceOf(JobNotPublishedException);
      expect(error).toMatchObject({ message: 'Job not published: SEND_INVOICE', cause });
    }
    expect(publisher.published.map(({ id }) => id)).toEqual(['1']);
  });

  it('takes the type of the data from the schema of the contract', () => {
    const publisher: IJobPublisher = new InMemoryJobPublisher();
    const handler: IJobHandler<StandardOutput<typeof sendInvoice.data>> = {
      run: async ({ data }) => {
        expectTypeOf(data).toEqualTypeOf<IInvoiceData>();
      },
    };
    expect(handler).toBeDefined();

    // Never called: it only has to compile, or not.
    const wrong = () =>
      // @ts-expect-error the orderId of the contract is a string
      publisher.publish(sendInvoice, { id: '1', data: { orderId: 1 } });
    expect(wrong).toBeDefined();
  });
});
