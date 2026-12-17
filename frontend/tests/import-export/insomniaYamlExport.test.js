import test from 'node:test';
import assert from 'node:assert/strict';
import {serializeExportDocument,exportDocumentMime} from '../../src/features/import-export/services/exportDocument.js';
import {exportCollectionByFormat,exportEnvironmentByFormat,exportFileName} from '../../src/features/import-export/services/exportFormats.js';
import {parseImportText} from '../../src/features/import-export/services/importExport.js';
import {createSmartExport} from '../../src/features/import-export/services/smartExport.js';
import {readZipDocuments} from '../../src/features/import-export/services/safeZipImport.js';
const request={name:'Echo',method:'POST',url:'https://example.invalid',format:'application/json',body:'{"amount":12345678901234567890}',rows:[],params:[],responseExamples:[{name:'OK',statusCode:200,body:'{"ok":true}'}]};
const collection={name:'Test',requests:[request]};
const env={name:'Dev',variables:[{key:'baseUrl',value:'https://example.invalid'}]};
test('Insomnia native scanner prefix and YAML collection round trip',()=>{
  const filename=exportFileName('Test','insomnia5');assert.match(filename,/\.yaml$/);
  const doc=exportCollectionByFormat([request],{format:'insomnia5'});
  const yaml=serializeExportDocument(doc,filename);
  assert.ok(yaml.startsWith('type: collection.insomnia.rest/5.0\n'));
  const imported=parseImportText(yaml);assert.equal(imported.requests[0].body,request.body);assert.equal(imported.requests[0].responseExamples[0].statusCode,200);
});
test('environment YAML prefix and MIME',()=>{
  const name=exportFileName('Dev','insomnia5','environment');
  const yaml=serializeExportDocument(exportEnvironmentByFormat(env,{format:'insomnia5'}),name);
  assert.ok(yaml.startsWith('type: environment.insomnia.rest/5.0\n'));assert.equal(exportDocumentMime(name),'application/yaml');assert.equal(parseImportText(yaml).environments[0].variables[0].value,env.variables[0].value);
});
test('single and mixed ZIP exports use native YAML; v4 remains JSON',async()=>{
  const single=createSmartExport({collections:[collection],format:'insomnia5'});assert.match(single.filename,/\.yaml$/);assert.equal(single.blob.type,'application/yaml');assert.ok((await single.blob.text()).startsWith('type: '));
  const mixed=createSmartExport({collections:[collection],environments:[env],format:'insomnia5'});const docs=await readZipDocuments(await mixed.blob.arrayBuffer(),{maxBytes:1024*1024,maxEntries:10});assert.equal(docs.length,2);for(const doc of docs){assert.match(doc.name,/\.yaml$/);assert.ok(doc.text.startsWith('type: '));assert.ok(parseImportText(doc.text));}
  const legacy=createSmartExport({collections:[collection],format:'insomnia'});assert.match(legacy.filename,/\.json$/);assert.equal(JSON.parse(await legacy.blob.text()).__export_format,4);
});
