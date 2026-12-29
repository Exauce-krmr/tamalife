// The assertions of the JavaScript unit tests (Vitest), with the expected value FIRST, as in xUnit: Assert.Equal(expected, actual).
// Run everything: npm test   (Vitest reads the configuration of vite.config.js)
import { expect } from 'vitest';

/** The expected value first, then the value obtained (deep and strict comparison). */
export function assertEqual(expected, actual) {
  expect(actual).toStrictEqual(expected);
}

/** For numbers computed by steps: equal within `delta`. */
export function assertNear(expected, actual, delta = 0.001) {
  expect(Math.abs(expected - actual)).toBeLessThanOrEqual(delta);
}
