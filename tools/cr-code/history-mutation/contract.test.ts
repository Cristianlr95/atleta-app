import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
// Only errors thrown in the actual test body count as failed assertions.
// Import/compilation failures happen before registration and remain infrastructure errors.
Object.assign(globalThis, {
  describe,
  it: (name: string, body: () => void) => it(name, () => {
    try { body(); } catch (error) {
      if (error instanceof assert.AssertionError) throw error;
      assert.fail('Unexpected exception from tested function: ' + String(error));
    }
  }),
  expect: (actual: unknown) => ({
    toBe: (expected: unknown) => assert.equal(actual, expected),
    toBeUndefined: () => assert.equal(actual, undefined),
  }),
});
await import('./match-history-insights.util.spec.ts');
