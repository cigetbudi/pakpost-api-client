import {test,expect} from '@playwright/test';
import {storedZip} from '../src/features/import-export/services/smartExport.js';

// Exercise the actual lazy browser bundle, not just Node's CommonJS loader.
// Synthetic data only; no server, credentials, or HTTP sends are required.
test('native Bruno ZIP parser initializes in the browser and previews collection and environment',async({page})=>{
  const zip=storedZip([
    {name:'bruno.json',text:JSON.stringify({name:'Native runtime fixture',version:'1',type:'collection'})},
    {name:'collection.bru',text:'auth {\n  mode: none\n}\n'},
    {name:'Health.bru',text:'meta {\n  name: Health\n  type: http\n  seq: 1\n}\n\nget {\n  url: {{BASE_URL}}/health\n  body: none\n  auth: none\n}\n'},
    {name:'environments/Dev.bru',text:'vars {\n  BASE_URL: https://example.invalid\n}\n'},
  ],{nativePaths:true});
  await page.goto('/');
  await page.getByRole('navigation',{name:'Context panels'}).getByRole('button',{name:'Import / Export',exact:true}).click();
  await page.locator('.pp-exchange-panel input[type=file]').setInputFiles({name:'native-runtime.zip',mimeType:'application/zip',buffer:Buffer.from(await zip.arrayBuffer())});
  await expect(page.getByRole('region',{name:'Import preview'})).toContainText('1 collections · 1 requests · 1 environments');
  await expect(page.getByRole('button',{name:'Import preview',exact:true})).toBeEnabled();
});
