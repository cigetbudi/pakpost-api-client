import test from 'node:test';
import assert from 'node:assert/strict';
import {readExplorerRendering,supportsOffscreenRendering,applyExplorerRendering} from '../../src/features/settings/services/explorerRendering.js';
test('rendering preference is safe outside browser and rejects unknown modes',()=>{
  assert.equal(readExplorerRendering(),'optimized');
  assert.equal(supportsOffscreenRendering(),false);
  assert.equal(applyExplorerRendering('standard'),'standard');
  assert.equal(applyExplorerRendering('unknown'),'optimized');
});
