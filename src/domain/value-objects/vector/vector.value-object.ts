import { ValueObject } from '../value-object.js';
import { InvalidVectorException } from './invalid-vector.exception.js';

export interface IVectorValueObjectOptions {
  dimensions?: number;
}

/**
 * Vector of finite numbers with linear algebra helpers, ported from nestjs-kit: the components must form a
 * non-empty array, every component must be finite and, when `options.dimensions` is set, the length must
 * match. Every failure, including operations on vectors of different dimensions, is an
 * `InvalidVectorException`.
 */
export class VectorValueObject extends ValueObject<number[], IVectorValueObjectOptions> {
  constructor(value: number[], options: IVectorValueObjectOptions = {}) {
    // Copy the input so later mutation of the caller's array cannot change the value object; a non-array
    // passes through untouched so validate() can reject it.
    super(Array.isArray(value) ? [...value] : value, options);
  }

  get value(): number[] {
    return [...this._value];
  }

  get dimensions(): number {
    return this._value.length;
  }

  /** Returns the Euclidean norm, or Infinity if the norm overflows a number. */
  magnitude(): number {
    const { scale, norm } = VectorValueObject.scaledNorm(this._value);
    return scale * norm;
  }

  normalize(): VectorValueObject {
    const { scale, norm } = VectorValueObject.scaledNorm(this._value);
    if (scale === 0) throw new InvalidVectorException('cannot normalize a zero vector');
    return new VectorValueObject(this._value.map((component) => (component / scale) / norm));
  }

  dotProduct(other: VectorValueObject): number {
    this.checkSameDimensions(other);
    return this._value.reduce((sum, component, index) => sum + component * other._value[index]!, 0);
  }

  /** Returns Infinity only if the distance itself overflows a number. */
  euclideanDistance(other: VectorValueObject): number {
    this.checkSameDimensions(other);
    const differences = this._value.map((component, index) => component - other._value[index]!);
    const { scale, norm } = VectorValueObject.scaledNorm(differences);
    // The distance is at least as long as its longest component, and Infinity cannot be scaled.
    return scale === Infinity ? Infinity : scale * norm;
  }

  cosineSimilarity(other: VectorValueObject): number {
    this.checkSameDimensions(other);
    const a = VectorValueObject.scaledNorm(this._value);
    const b = VectorValueObject.scaledNorm(other._value);
    if (a.scale === 0 || b.scale === 0) {
      throw new InvalidVectorException('cannot compute the cosine similarity with a zero vector');
    }
    const scaledDot = this._value.reduce(
      (sum, component, index) => sum + (component / a.scale) * (other._value[index]! / b.scale),
      0,
    );
    // Roundoff can push parallel or antiparallel results just beyond the valid range.
    return Math.max(-1, Math.min(1, scaledDot / (a.norm * b.norm)));
  }

  protected validate(): void {
    if (!Array.isArray(this._value)) {
      throw new InvalidVectorException('value must be an array of numbers');
    }
    if (this._value.length === 0) {
      throw new InvalidVectorException('value must not be empty');
    }
    const { dimensions } = this.options;
    if (dimensions !== undefined && this._value.length !== dimensions) {
      throw new InvalidVectorException(`must have exactly ${dimensions} dimensions, got ${this._value.length}`);
    }
    this._value.forEach((component, index) => {
      if (!Number.isFinite(component)) {
        throw new InvalidVectorException(`component at index ${index} must be a finite number`);
      }
    });
  }

  toPrimitives(): readonly number[] {
    return [...this._value];
  }

  private static scaledNorm(components: readonly number[]): { scale: number; norm: number } {
    const sumOfSquares = components.reduce((sum, component) => sum + component * component, 0);
    // Preserve the original rounding when the squared length is safely in range.
    // Leave room at both ends for the product of norms used by cosineSimilarity.
    if (sumOfSquares > 1e-290 && sumOfSquares < 1e300) {
      return { scale: 1, norm: Math.sqrt(sumOfSquares) };
    }

    // Keep the scale separate: the length may not fit in a number even though its direction does.
    let scale = 0;
    for (const component of components) scale = Math.max(scale, Math.abs(component));
    if (scale === 0) return { scale, norm: 0 };
    const sum = components.reduce((total, component) => total + (component / scale) ** 2, 0);
    return { scale, norm: Math.sqrt(sum) };
  }

  private checkSameDimensions(other: VectorValueObject): void {
    if (this._value.length !== other._value.length) {
      throw new InvalidVectorException(
        `cannot combine vectors of different dimensions (${this._value.length} and ${other._value.length})`,
      );
    }
  }
}