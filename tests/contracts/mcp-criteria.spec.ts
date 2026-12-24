import { describe, expect, it } from 'vitest';

import { Query } from '../../src/application/queries/query.js';
import { Criteria } from '../../src/domain/querying/criteria/criteria.js';
import { FilterFieldRegistry } from '../../src/domain/querying/filter-field-registry/filter-field-registry.js';
import { InMemoryCommandBus } from '../../src/infrastructure/buses/in-memory-command-bus.js';
import { InMemoryQueryBus } from '../../src/infrastructure/buses/in-memory-query-bus.js';
import { toCriteria, type ICriteriaInput } from '../../src/transport/index.js';
import { McpToolRegistry } from '../../src/transport/mcp/index.js';

class FindNotes extends Query<string[]> {
  constructor(readonly criteria: Criteria) {
    super();
  }
}

const options = {
  fields: new FilterFieldRegistry({ createdAt: 'date', status: 'string' }),
  defaultPageSize: 20,
  maxPageSize: 100,
};

describe('criteria from the arguments of an MCP tool', () => {
  it('reaches the query handler with a date sent as text and an in with several values', async () => {
    const received: Criteria[] = [];
    const queryBus = new InMemoryQueryBus();
    queryBus.register(FindNotes, {
      execute: ({ criteria }) => {
        received.push(criteria);
        return Promise.resolve([]);
      },
    });
    const registry = new McpToolRegistry(new InMemoryCommandBus(), queryBus);
    registry.register<string[]>({
      name: 'find-notes',
      description: 'Finds notes',
      createMessage: (input) => new FindNotes(toCriteria(input as ICriteriaInput, options)),
    });

    await registry.dispatch('find-notes', {
      filters: [
        { field: 'createdAt', operator: 'gt', value: '2026-01-31' },
        { field: 'status', operator: 'in', value: ['draft', 'published'] },
      ],
      sorts: [{ field: 'createdAt', direction: 'desc' }],
      pagination: { page: 2 },
    });

    expect(received).toEqual([
      new Criteria({
        filters: [
          { field: 'createdAt', operator: 'gt', value: new Date('2026-01-31T00:00:00.000Z') },
          { field: 'status', operator: 'in', value: ['draft', 'published'] },
        ],
        sorts: [{ field: 'createdAt', direction: 'desc' }],
        pagination: { page: 2, pageSize: 20 },
      }),
    ]);
  });
});
