import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as ts from 'typescript';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const CONSUMER = join(ROOT, 'tests/contracts/consumer.ts').replaceAll('\\', '/');

/** Codes of the type errors a consumer gets with plain `strict`, without the stricter flags this kit enables. */
function errorCodesUnderPlainStrict(code: string): number[] {
  const options: ts.CompilerOptions = {
    target: ts.ScriptTarget.ES2023,
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    lib: ['lib.es2023.d.ts', 'lib.es2024.string.d.ts'],
    types: ['node'],
    strict: true,
    skipLibCheck: true,
    noEmit: true,
  };
  const host = ts.createCompilerHost(options);
  const { fileExists, getSourceFile } = host;
  host.getCurrentDirectory = () => ROOT;
  host.fileExists = (file) => file === CONSUMER || fileExists(file);
  host.getSourceFile = (file, ...rest) =>
    file === CONSUMER ? ts.createSourceFile(file, code, ts.ScriptTarget.ES2023) : getSourceFile(file, ...rest);
  return ts.getPreEmitDiagnostics(ts.createProgram([CONSUMER], options, host)).map(({ code: error }) => error);
}

describe('message result types under plain strict', () => {
  it('keeps undefined in the result of a query and a command', () => {
    const codes = errorCodesUnderPlainStrict(`
      import { Command, type ICommandBus } from '../../src/application/index.js';
      import { Query, type IQueryBus } from '../../src/application/index.js';
      class FindUser extends Query<{ name: string } | undefined> {}
      class TakeUser extends Command<{ name: string } | undefined> {}
      export async function run(queries: IQueryBus, commands: ICommandBus): Promise<void> {
        const found = await queries.ask(new FindUser());
        found.name;
        const taken = await commands.dispatch(new TakeUser());
        taken.name;
      }
    `);

    // TS18048: '...' is possibly 'undefined'.
    expect(codes).toEqual([18048, 18048]);
  }, 60_000);
});
