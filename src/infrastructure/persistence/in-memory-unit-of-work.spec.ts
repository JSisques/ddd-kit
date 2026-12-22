import { describe, expect, it } from 'vitest';

import { InMemoryUnitOfWork } from './in-memory-unit-of-work.js';
import { UnitOfWorkNotActiveException } from './unit-of-work-not-active.exception.js';

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve: () => void = () => undefined;
  const promise = new Promise<void>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

describe('InMemoryUnitOfWork', () => {
  it('runs the changes registered inside the work in registration order when the work resolves', async () => {
    const uow = new InMemoryUnitOfWork();
    const log: string[] = [];

    const result = await uow.run(async () => {
      log.push('work');
      uow.registerChange(() => log.push('first'));
      uow.registerChange(() => log.push('second'));
      return 'done';
    });

    expect(result).toBe('done');
    expect(log).toEqual(['work', 'first', 'second']);
  });

  it('commits the changes after synchronous work too', async () => {
    const uow = new InMemoryUnitOfWork();
    const log: string[] = [];

    const result = uow.run(() => {
      uow.registerChange(() => log.push('commit'));
      return 42;
    });

    await expect(result).resolves.toBe(42);
    expect(log).toEqual(['commit']);
  });

  it('discards the changes when the work throws and rethrows the error unchanged', async () => {
    const uow = new InMemoryUnitOfWork();
    const log: string[] = [];
    const failure = new Error('work failed');

    await expect(
      uow.run(() => {
        uow.registerChange(() => log.push('commit'));
        throw failure;
      }),
    ).rejects.toBe(failure);

    expect(log).toEqual([]);
  });

  it('throws UnitOfWorkNotActiveException when a change is registered outside any running work', () => {
    const uow = new InMemoryUnitOfWork();

    let thrown: unknown;
    try {
      uow.registerChange(() => undefined);
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(UnitOfWorkNotActiveException);
    expect(thrown).toMatchObject({ code: UnitOfWorkNotActiveException.CODE });
  });

  it('throws UnitOfWorkNotActiveException again once every work has settled', async () => {
    const uow = new InMemoryUnitOfWork();
    await uow.run(() => {
      uow.registerChange(() => undefined);
    });

    expect(() => uow.registerChange(() => undefined)).toThrow(UnitOfWorkNotActiveException);
  });

  it('joins a nested run to the outer one: its changes commit when the outer run ends, after the changes registered before', async () => {
    const uow = new InMemoryUnitOfWork();
    const log: string[] = [];

    const result = await uow.run(() => {
      uow.registerChange(() => log.push('outer'));
      return uow.run(() => {
        uow.registerChange(() => log.push('inner'));
        return 'inner-result';
      });
    });

    expect(result).toBe('inner-result');
    expect(log).toEqual(['outer', 'inner']);
  });

  it('discards the changes of a nested run that succeeded when the outer run throws later', async () => {
    const uow = new InMemoryUnitOfWork();
    const log: string[] = [];
    const failure = new Error('outer failed');

    await expect(
      uow.run(async () => {
        await uow.run(() => uow.registerChange(() => log.push('inner')));
        throw failure;
      }),
    ).rejects.toBe(failure);

    expect(log).toEqual([]);
  });

  it('discards only the inner scope when a nested run throws, leaving the outer changes to commit', async () => {
    const uow = new InMemoryUnitOfWork();
    const log: string[] = [];

    await uow.run(async () => {
      uow.registerChange(() => log.push('outer'));
      await uow
        .run(() => {
          uow.registerChange(() => log.push('inner'));
          throw new Error('inner failed');
        })
        .catch(() => log.push('inner-discarded'));
    });

    expect(log).toEqual(['inner-discarded', 'outer']);
  });

  it('propagates a commit that throws after the changes already committed in that scope', async () => {
    const uow = new InMemoryUnitOfWork();
    const log: string[] = [];
    const failure = new Error('commit failed');

    await expect(
      uow.run(() => {
        uow.registerChange(() => log.push('first'));
        uow.registerChange(() => {
          throw failure;
        });
        uow.registerChange(() => log.push('third'));
      }),
    ).rejects.toBe(failure);

    expect(log).toEqual(['first']);
  });

  it('awaits an asynchronous change before the next one', async () => {
    const uow = new InMemoryUnitOfWork();
    const log: string[] = [];

    await uow.run(() => {
      uow.registerChange(async () => {
        await Promise.resolve();
        log.push('function');
      });
      uow.registerChange({
        commit: async () => {
          await Promise.resolve();
          log.push('object');
        },
      });
      uow.registerChange(() => log.push('last'));
    });

    expect(log).toEqual(['function', 'object', 'last']);
  });

  it('rejects when an asynchronous change fails, without running the remaining ones', async () => {
    const uow = new InMemoryUnitOfWork();
    const log: string[] = [];
    const failure = new Error('commit failed');

    await expect(
      uow.run(() => {
        uow.registerChange(async () => {
          await Promise.resolve();
          throw failure;
        });
        uow.registerChange({ commit: () => void log.push('next'), afterCommit: async () => void log.push('after') });
      }),
    ).rejects.toBe(failure);

    expect(log).toEqual([]);
  });

  it('commits synchronous changes with no other code in between', async () => {
    const uow = new InMemoryUnitOfWork();
    const log: string[] = [];

    await uow.run(() => {
      uow.registerChange(() => {
        log.push('first');
        void Promise.resolve().then(() => log.push('other code'));
      });
      uow.registerChange(() => log.push('second'));
    });

    expect(log.slice(0, 2)).toEqual(['first', 'second']);
  });

  it('commits each overlapping run its own changes and discards only those of the run that throws', async () => {
    const uow = new InMemoryUnitOfWork();
    const log: string[] = [];
    const bothStarted = deferred();

    const committed = uow.run(async () => {
      await bothStarted.promise;
      uow.registerChange(() => log.push('committed'));
    });
    const rolledBack = uow.run(async () => {
      bothStarted.resolve();
      await Promise.resolve();
      uow.registerChange(() => log.push('rolled-back'));
      throw new Error('work failed');
    });

    const results = await Promise.allSettled([committed, rolledBack]);
    expect(results.map((result) => result.status)).toEqual(['fulfilled', 'rejected']);
    expect(log).toEqual(['committed']);
  });

  it('throws UnitOfWorkNotActiveException for a change registered by code that outlived its run', async () => {
    const uow = new InMemoryUnitOfWork();
    const log: string[] = [];
    const settled = deferred();
    let late: Promise<void> = Promise.resolve();

    await uow.run(() => {
      late = settled.promise.then(() => uow.registerChange(() => log.push('late')));
    });
    settled.resolve();

    await expect(late).rejects.toThrow(UnitOfWorkNotActiveException);
    expect(log).toEqual([]);
  });

  it('rejects a nested run that ends after its outer run instead of losing its changes silently', async () => {
    const uow = new InMemoryUnitOfWork();
    const log: string[] = [];
    const settled = deferred();
    let inner: Promise<void> = Promise.resolve();

    await uow.run(() => {
      inner = uow.run(async () => {
        uow.registerChange(() => log.push('inner'));
        await settled.promise;
      });
    });
    settled.resolve();

    await expect(inner).rejects.toThrow(UnitOfWorkNotActiveException);
    expect(log).toEqual([]);
  });

  it('joins the run still open when the nested run that started the code has already settled', async () => {
    const uow = new InMemoryUnitOfWork();
    const log: string[] = [];
    const settled = deferred();
    const failure = new Error('outer failed');

    await expect(
      uow.run(async () => {
        let next: Promise<void> = Promise.resolve();
        await uow.run(() => {
          next = settled.promise.then(() => uow.run(() => uow.registerChange(() => log.push('next'))));
        });
        settled.resolve();
        await next;
        throw failure;
      }),
    ).rejects.toBe(failure);

    expect(log).toEqual([]);
  });

  it('commits on its own a run started by code that outlived an earlier run', async () => {
    const uow = new InMemoryUnitOfWork();
    const log: string[] = [];
    const settled = deferred();
    let next: Promise<void> = Promise.resolve();

    await uow.run(() => {
      next = settled.promise.then(() => uow.run(() => uow.registerChange(() => log.push('next'))));
    });
    settled.resolve();
    await next;

    expect(log).toEqual(['next']);
  });
});

describe('InMemoryUnitOfWork change objects', () => {
  it('checks every change, then commits in order, then runs the after-commit actions', async () => {
    const uow = new InMemoryUnitOfWork();
    const log: string[] = [];
    const change = (name: string) => ({
      check: () => log.push(`check ${name}`),
      commit: () => log.push(`commit ${name}`),
      afterCommit: async () => {
        log.push(`after ${name}`);
      },
    });

    await uow.run(() => {
      uow.registerChange(change('a'));
      uow.registerChange(() => log.push('plain'));
      uow.registerChange(change('b'));
    });

    expect(log).toEqual(['check a', 'check b', 'commit a', 'plain', 'commit b', 'after a', 'after b']);
  });

  it('applies nothing when a check throws', async () => {
    const uow = new InMemoryUnitOfWork();
    const log: string[] = [];
    const failure = new Error('check failed');

    await expect(
      uow.run(() => {
        uow.registerChange(() => log.push('plain'));
        uow.registerChange({
          check: () => {
            throw failure;
          },
          commit: () => log.push('commit'),
          afterCommit: async () => {
            log.push('after');
          },
        });
      }),
    ).rejects.toBe(failure);

    expect(log).toEqual([]);
  });

  it('gives each check the changes that commit before it', async () => {
    const uow = new InMemoryUnitOfWork();
    const first = () => undefined;
    let earlier: readonly unknown[] = [];

    await uow.run(() => {
      uow.registerChange(first);
      uow.registerChange({ check: (changes) => (earlier = changes), commit: () => undefined });
    });

    expect(earlier).toEqual([first]);
  });

  it('runs every after-commit action and rejects with all their errors', async () => {
    const uow = new InMemoryUnitOfWork();
    const log: string[] = [];
    const errors = [new Error('one'), new Error('two')];

    const result = uow.run(() => {
      for (const error of errors) {
        uow.registerChange({
          commit: () => log.push('commit'),
          afterCommit: async () => {
            throw error;
          },
        });
      }
      uow.registerChange({
        commit: () => log.push('commit'),
        afterCommit: async () => {
          log.push('after');
        },
      });
    });

    await expect(result).rejects.toBeInstanceOf(AggregateError);
    await expect(result).rejects.toMatchObject({ errors });
    expect(log).toEqual(['commit', 'commit', 'commit', 'after']);
  });

  it('starts a new top-level run from an after-commit action', async () => {
    const uow = new InMemoryUnitOfWork();
    const log: string[] = [];

    await uow.run(() => {
      uow.registerChange({
        commit: () => log.push('commit'),
        afterCommit: async () => {
          expect(uow.pendingChanges()).toBeUndefined();
          await uow.run(() => uow.registerChange(() => log.push('next')));
          log.push('after');
        },
      });
    });

    expect(log).toEqual(['commit', 'next', 'after']);
  });

  it('lists the pending changes of the running scope and its outer ones, outer first', async () => {
    const uow = new InMemoryUnitOfWork();
    const outer = () => undefined;
    const inner = () => undefined;

    expect(uow.pendingChanges()).toBeUndefined();
    await uow.run(async () => {
      uow.registerChange(outer);
      await uow.run(() => {
        uow.registerChange(inner);
        expect(uow.pendingChanges()).toEqual([outer, inner]);
      });
      expect(uow.pendingChanges()).toEqual([outer, inner]);
    });
  });
});
