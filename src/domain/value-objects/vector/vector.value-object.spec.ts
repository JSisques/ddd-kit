import { describe, expect, it } from 'vitest';

import { InvalidVectorException } from './invalid-vector.exception.js';
import { VectorValueObject } from './vector.value-object.js';

describe('VectorValueObject', () => {
  it('builds from components and exposes them', () => {
    const vector = new VectorValueObject([3, 4]);

    expect(vector.dimensions).toBe(2);
    expect(vector.value).toEqual([3, 4]);
    expect(vector.toPrimitives()).toEqual([3, 4]);
  });

  it('computes magnitude, normalization, dot product, distance and cosine similarity', () => {
    const vector = new VectorValueObject([3, 4]);

    expect(vector.magnitude()).toBe(5);
    expect(vector.normalize().value).toEqual([0.6, 0.8]);
    expect(vector.dotProduct(new VectorValueObject([1, 2]))).toBe(11);
    expect(vector.euclideanDistance(new VectorValueObject([0, 0]))).toBe(5);
    expect(new VectorValueObject([1, 0]).cosineSimilarity(new VectorValueObject([0, 1]))).toBeCloseTo(0);
    expect(vector.cosineSimilarity(vector)).toBeCloseTo(1);
  });

  it.each([
    [[2, 10, 11], 15],
    [[2, 7, 26], 27],
  ] as const)('preserves the exact magnitude of %j', (components, expected) => {
    expect(new VectorValueObject([...components]).magnitude()).toBe(expected);
  });

  it.each([
    [[2, 10, 11], [0, 0, 0], 15],
    [[1e200, 0], [0, 0], 1e200],
    [[1e-200, 0], [0, 0], 1e-200],
    [[1e200, 1], [1e200, 1], 0],
    [[1e308, 0], [-1e308, 0], Infinity],
  ] as const)('computes the distance between %j and %j', (a, b, expected) => {
    const distance = new VectorValueObject([...a]).euclideanDistance(new VectorValueObject([...b]));

    expect(distance).toBe(expected);
  });

  it('adds up large differences in several components', () => {
    const distance = new VectorValueObject([3e200, 0]).euclideanDistance(new VectorValueObject([0, 4e200]));

    expect(distance / 5e200).toBeCloseTo(1, 14);
  });

  it('preserves exact normalization of an ordinary vector', () => {
    expect(new VectorValueObject([7, 24]).normalize().value).toEqual([0.28, 0.96]);
  });

  it.each([
    [1e149, 1e-149],
    [1e149, 1e200],
    [1e-149, 1e-200],
  ])('keeps cosine stable with vectors scaled by %s and %s', (a, b) => {
    const vector = new VectorValueObject([a, a]);

    expect(vector.cosineSimilarity(new VectorValueObject([b, b]))).toBeCloseTo(1, 14);
    expect(vector.cosineSimilarity(new VectorValueObject([b, -b]))).toBeCloseTo(0, 14);
  });

  it.each([1e200, 1e-200])('keeps a representable magnitude at scale %s', (scale) => {
    const vector = new VectorValueObject([scale, scale]);

    expect(vector.magnitude() / scale).toBeCloseTo(Math.SQRT2, 14);
  });

  it.each([1e200, 1e-200, Number.MAX_VALUE, Number.MIN_VALUE])(
    'normalizes a nonzero vector at scale %s',
    (scale) => {
      const [a, b] = new VectorValueObject([scale, -scale]).normalize().value;

      expect(a).toBeCloseTo(Math.SQRT1_2, 14);
      expect(b).toBeCloseTo(-Math.SQRT1_2, 14);
    },
  );

  it('reports an infinite magnitude only when the vector is too long to represent', () => {
    const vector = new VectorValueObject([Number.MAX_VALUE, Number.MAX_VALUE]);

    expect(vector.magnitude()).toBe(Number.POSITIVE_INFINITY);
    expect(new VectorValueObject([Number.MAX_VALUE, 0]).magnitude()).toBe(Number.MAX_VALUE);
    expect(new VectorValueObject([Number.MIN_VALUE, 0]).magnitude()).toBe(Number.MIN_VALUE);
  });

  it.each([1e200, 1e-200, Number.MAX_VALUE, Number.MIN_VALUE])(
    'keeps cosine similarity finite at scale %s',
    (scale) => {
      const vector = new VectorValueObject([scale, scale]);

      expect(vector.cosineSimilarity(vector)).toBeCloseTo(1, 14);
      expect(vector.cosineSimilarity(new VectorValueObject([1e-210, -1e-210]))).toBeCloseTo(0, 14);
      expect(vector.cosineSimilarity(new VectorValueObject([-1, -1]))).toBeCloseTo(-1, 14);
    },
  );

  it('accepts a vector that matches options.dimensions', () => {
    const vector = new VectorValueObject([1, 2, 3], { dimensions: 3 });

    expect(vector.dimensions).toBe(3);
  });

  it.each([
    ['an empty array', []],
    ['a string', '3,4' as unknown as number[]],
    ['null', null as unknown as number[]],
    ['a NaN component', [1, Number.NaN]],
    ['an infinite component', [1, Number.POSITIVE_INFINITY]],
  ])('rejects %s', (_label, value) => {
    expect(() => new VectorValueObject(value)).toThrow(InvalidVectorException);
    expect(() => new VectorValueObject(value)).toThrow(
      expect.objectContaining({ code: InvalidVectorException.CODE }),
    );
  });

  it('rejects a length that differs from options.dimensions', () => {
    expect(() => new VectorValueObject([1, 2], { dimensions: 3 })).toThrow(InvalidVectorException);
    expect(() => new VectorValueObject([1, 2], { dimensions: 3 })).toThrow(
      expect.objectContaining({ code: InvalidVectorException.CODE }),
    );
  });

  it.each([
    ['normalize of a zero vector', () => new VectorValueObject([0, 0]).normalize()],
    [
      'cosine similarity with a zero vector',
      () => new VectorValueObject([0, 0]).cosineSimilarity(new VectorValueObject([1, 0])),
    ],
    [
      'cosine similarity of a zero vector',
      () => new VectorValueObject([1, 0]).cosineSimilarity(new VectorValueObject([0, 0])),
    ],
    [
      'dot product of vectors with different dimensions',
      () => new VectorValueObject([1, 2]).dotProduct(new VectorValueObject([1, 2, 3])),
    ],
    [
      'distance between vectors with different dimensions',
      () => new VectorValueObject([1, 2]).euclideanDistance(new VectorValueObject([1, 2, 3])),
    ],
    [
      'cosine similarity of vectors with different dimensions',
      () => new VectorValueObject([1, 2]).cosineSimilarity(new VectorValueObject([1, 2, 3])),
    ],
  ])('rejects %s', (_label, operation) => {
    expect(operation).toThrow(InvalidVectorException);
    expect(operation).toThrow(expect.objectContaining({ code: InvalidVectorException.CODE }));
  });

  it('reports the failure reason in the message', () => {
    expect(() => new VectorValueObject([])).toThrow('Invalid vector: value must not be empty');
    expect(() => new VectorValueObject([1, 2], { dimensions: 3 })).toThrow(
      'Invalid vector: must have exactly 3 dimensions, got 2',
    );
    expect(() => new VectorValueObject([1, 2]).dotProduct(new VectorValueObject([1, 2, 3]))).toThrow(
      'Invalid vector: cannot combine vectors of different dimensions (2 and 3)',
    );
  });

  it('copies the input array, so later mutation does not change the value object', () => {
    const components = [3, 4];
    const vector = new VectorValueObject(components);

    components[0] = 99;

    expect(vector.value).toEqual([3, 4]);
  });

  it('returns a copy from the value getter', () => {
    const vector = new VectorValueObject([3, 4]);

    vector.value[0] = 99;

    expect(vector.value).toEqual([3, 4]);
  });

  it('is equal to another vector with the same components', () => {
    const vector = new VectorValueObject([1, 2, 3]);

    expect(vector.equals(new VectorValueObject([1, 2, 3]))).toBe(true);
    expect(vector.equals(new VectorValueObject([3, 2, 1]))).toBe(false);
    expect(vector.equals(new VectorValueObject([1, 2]))).toBe(false);
  });

  it('limits the cosine similarity to [-1, 1], where rounding would pass it', () => {
    // Without the limit these give 1.0000000000000002 and -1.0000000000000002.
    const vector = new VectorValueObject([0.1, 0.6]);
    const opposite = new VectorValueObject(vector.value.map((component) => -component));

    expect(vector.cosineSimilarity(vector)).toBe(1);
    expect(vector.cosineSimilarity(opposite)).toBe(-1);
    expect(Math.acos(vector.cosineSimilarity(vector))).toBe(0);
  });
});