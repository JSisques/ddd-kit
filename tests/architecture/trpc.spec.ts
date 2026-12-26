import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { importSpecifiers, isPackageSpecifier, sourceFiles } from './import-specifiers.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const SRC = join(ROOT, 'src');
const TRPC = join(SRC, 'transport', 'trpc');

const PACKAGE_SPECIFIER = '@trpc/server';
const CLIENT_SPECIFIER = '@trpc/client';
const SUBPATH_SPECIFIER = '@jsisques/ddd-kit/trpc';

function underTrpc(file: string): boolean {
  return file.startsWith(TRPC + sep);
}

// Loading the package anywhere in this file fails, as it does in an application that did not install it.
vi.mock('@trpc/server', () => {
  throw new Error('the @trpc/server package was loaded');
});
vi.mock('@trpc/server/http', () => {
  throw new Error('the @trpc/server package was loaded');
});
vi.mock('@trpc/server/rpc', () => {
  throw new Error('the @trpc/server package was loaded');
});

describe('trpc subpath isolation', () => {
  it('loads the transport and presentation entry points without loading the @trpc/server package', async () => {
    const transport = await import('../../src/transport/index.js');
    const presentation = await import('../../src/presentation/index.js');
    expect(transport.toProblemDetails).toBeTypeOf('function');
    expect(presentation.toProblemDetailsErrorFromTRPC).toBeTypeOf('function');
    await expect(import('../../src/transport/trpc/index.js')).rejects.toThrow();
  });

  it('keeps the @trpc/server package and the trpc subpath out of every source file outside src/transport/trpc', () => {
    const violations = sourceFiles(SRC)
      .filter((file) => !underTrpc(file))
      .flatMap((file) =>
        importSpecifiers(file)
          .filter((specifier) => {
            if (isPackageSpecifier(specifier, PACKAGE_SPECIFIER) || specifier === SUBPATH_SPECIFIER) return true;
            return specifier.startsWith('.') && resolve(dirname(file), specifier).startsWith(TRPC + sep);
          })
          .map((specifier) => `${file.slice(SRC.length + 1)} -> ${specifier}`),
      );
    expect(violations).toEqual([]);
  });

  it('keeps the @trpc/client package out of every source file', () => {
    const violations = sourceFiles(SRC).flatMap((file) =>
      importSpecifiers(file)
        .filter((specifier) => isPackageSpecifier(specifier, CLIENT_SPECIFIER))
        .map((specifier) => `${file.slice(SRC.length + 1)} -> ${specifier}`),
    );
    expect(violations).toEqual([]);
  });

  it('lets src/transport/trpc import only @trpc/server, itself and the domain, application and transport layers of the kit', () => {
    const violations = sourceFiles(TRPC).flatMap((file) =>
      importSpecifiers(file)
        .filter((specifier) => {
          if (specifier.startsWith('node:')) return false;
          if (isPackageSpecifier(specifier, PACKAGE_SPECIFIER)) return false;
          if (!specifier.startsWith('.')) return true;
          const target = resolve(dirname(file), specifier);
          if (target.startsWith(TRPC + sep)) return false; // relative imports within src/transport/trpc
          const inLayer = (layer: string) => target.startsWith(join(SRC, layer) + sep);
          return !inLayer('domain') && !inLayer('application') && !inLayer('transport');
        })
        .map((specifier) => `${file.slice(TRPC.length + 1)} -> ${specifier}`),
    );
    expect(violations).toEqual([]);
  });

  it('exposes a trpc entry point', () => {
    expect(existsSync(join(TRPC, 'index.ts'))).toBe(true);
  });
});

describe('trpc subpath packaging', () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
    exports: Record<string, { types: string; default: string }>;
    peerDependencies?: Record<string, string>;
    peerDependenciesMeta?: Record<string, { optional?: boolean }>;
  };

  it('exports ./trpc following the subpath pattern', () => {
    expect(pkg.exports['./trpc']).toEqual({
      types: './dist/transport/trpc/index.d.ts',
      default: './dist/transport/trpc/index.js',
    });
  });

  it('declares @trpc/server as an optional peer dependency', () => {
    expect(pkg.peerDependencies?.[PACKAGE_SPECIFIER]).toBe('^11.4.0');
    expect(pkg.peerDependenciesMeta?.[PACKAGE_SPECIFIER]?.optional).toBe(true);
  });
});
