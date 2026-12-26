import { readFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { importSpecifiers, sourceFiles } from './import-specifiers.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const SRC = join(ROOT, 'src');
const GRPC = join(SRC, 'transport', 'grpc');

describe('grpc subpath isolation', () => {
  it('keeps the grpc subpath out of every source file outside src/transport/grpc', () => {
    const violations = sourceFiles(SRC)
      .filter((file) => !file.startsWith(GRPC + sep))
      .flatMap((file) =>
        importSpecifiers(file)
          .filter(
            (specifier) =>
              specifier === '@jsisques/ddd-kit/grpc' ||
              (specifier.startsWith('.') && resolve(dirname(file), specifier).startsWith(GRPC + sep)),
          )
          .map((specifier) => `${file.slice(SRC.length + 1)} -> ${specifier}`),
      );
    expect(violations).toEqual([]);
  });

  it('imports no package, only the domain, application and transport layers of the kit', () => {
    const allowed = ['domain', 'application', 'transport'].map((layer) => join(SRC, layer) + sep);
    const violations = sourceFiles(GRPC).flatMap((file) =>
      importSpecifiers(file)
        .filter((specifier) => {
          const target = resolve(dirname(file), specifier);
          return !specifier.startsWith('.') || !allowed.some((layer) => target.startsWith(layer));
        })
        .map((specifier) => `${file.slice(GRPC.length + 1)} -> ${specifier}`),
    );
    expect(violations).toEqual([]);
  });

  it('exports ./grpc following the subpath pattern', () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { exports: Record<string, unknown> };
    expect(pkg.exports['./grpc']).toEqual({
      types: './dist/transport/grpc/index.d.ts',
      default: './dist/transport/grpc/index.js',
    });
  });
});
