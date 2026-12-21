import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCacheName, swStatusText, type UpdateState } from '../../src/update.ts';

test('update: cache names parse to version and build; others are ignored', () => {
  assert.deepEqual(parseCacheName('repbound-0.3.0-alpha.3-5fe1065e4700'), { version: '0.3.0-alpha.3', build: '5fe1065e4700' });
  assert.deepEqual(parseCacheName('repbound-0.2.0-bf84ef784a38'), { version: '0.2.0', build: 'bf84ef784a38' });
  assert.equal(parseCacheName('repbound-0.2.0'), undefined);
  assert.equal(parseCacheName('other-cache'), undefined);
});

test('update: service-worker status text', () => {
  const base: UpdateState = { supported: true, registered: true, controlled: true, waiting: false, installing: false, installed: { version: '1' } };
  assert.equal(swStatusText({ ...base, supported: false }), 'not supported');
  assert.equal(swStatusText({ ...base, registered: false }), 'not registered');
  assert.equal(swStatusText({ ...base, waiting: true }), 'update waiting');
  assert.equal(swStatusText({ ...base, installing: true }), 'installing update');
  assert.equal(swStatusText(base), 'active');
  assert.equal(swStatusText({ ...base, controlled: false }), 'registered, not controlling yet');
});
