import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { versionManifestPlugin } from '../../scripts/version-manifest.mjs';
import { CLIENT_API_VERSION } from '../../src/features/settings/services/systemCompatibility.js';

test('version manifest is generated from actual package version and API contract', () => {
  const { version } = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
  const emitted = [];
  versionManifestPlugin().generateBundle.call({ emitFile: asset => emitted.push(asset) });
  assert.equal(emitted.length, 1);
  assert.equal(emitted[0].fileName, 'version.json');
  assert.deepEqual(JSON.parse(emitted[0].source), { service: 'pakpost-web', version, clientApiVersion: CLIENT_API_VERSION });
});
