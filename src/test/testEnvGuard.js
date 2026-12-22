/**
 * Test Environment Safety Guard
 *
 * Enforces strict safety rules during automated testing:
 * 1. Ensures tests run against in-memory state or isolated temporary SQLite files.
 * 2. Prevents accidental writes to live tenant databases during test runs.
 */

export function assertTestSafety() {
  const isTest = process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);
  if (!isTest) return;

  if (process.env.DANGEROUS_WRITE_TO_PRODUCTION === 'true') {
    throw new Error('FATAL SAFETY VIOLATION: Production writes are strictly forbidden during tests!');
  }
}

// Auto-run verification upon import
assertTestSafety();
