import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateCompatibility, healthState } from '../../src/features/settings/services/systemCompatibility.js';

const metadata = { service: 'pakpost-api', version: '0.1.6', apiVersion: 1, minClientApiVersion: 1, maxClientApiVersion: 1 };

test('product versions do not determine API compatibility', () => {
  assert.equal(evaluateCompatibility(metadata), 'compatible');
  assert.equal(evaluateCompatibility({ ...metadata, version: '9.2.0' }), 'compatible');
  assert.equal(evaluateCompatibility({ ...metadata, minClientApiVersion: 2, maxClientApiVersion: 3 }), 'client-outdated');
  assert.equal(evaluateCompatibility(metadata, 2), 'server-outdated');
  assert.equal(evaluateCompatibility({ ...metadata, maxClientApiVersion: 3 }, 2), 'compatible');
});

test('legacy and malformed metadata are unknown, not incompatible', () => {
  for (const input of [null, {}, { ...metadata, service: 'other' }, { ...metadata, apiVersion: '1' }, { ...metadata, maxClientApiVersion: 0 }]) {
    assert.equal(evaluateCompatibility(input), 'unknown');
  }
});

test('health requires valid status payload, not just HTTP 200', () => {
  assert.equal(healthState({ status: 200, data: { status: 'healthy' } }), 'healthy');
  assert.equal(healthState({ status: 503, data: { status: 'unavailable' } }), 'unavailable');
  assert.equal(healthState({ status: 200, data: null }), 'unknown');
  assert.equal(healthState({ status: 404, data: null }), 'unknown');
  assert.equal(healthState({ reachable: false }), 'unavailable');
});
