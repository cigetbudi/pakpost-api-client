import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = name => readFileSync(new URL(`../../src/features/settings/${name}`, import.meta.url), 'utf8');

test('health and about display only the current platform version', () => {
  const panel = read('components/SystemHealthPanel.jsx');
  const version = read('components/PakpostVersion.jsx');
  assert.match(panel, /desktop \? 'Desktop version' : 'Web version'/);
  assert.match(panel, /!local && <div>/);
  assert.match(version, /desktop\?'Desktop':'Web'/);
  assert.doesNotMatch(panel + version, /Bundled Web|Server Web/);
  assert.match(panel, /usePakpostVersion\(\)/);
});

test('health no longer requests unused web manifest or adds remote calls in local mode', () => {
  const diagnostics = read('services/systemDiagnostics.js');
  assert.doesNotMatch(diagnostics, /inspectSystem\('\/version\.json'/);
  assert.match(diagnostics, /if \(profile\.kind === 'local'\) return/);
  assert.match(diagnostics, /serverCompatibility\(signal\)/);
});
