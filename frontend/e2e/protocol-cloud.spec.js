import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
const approve=async(page,name)=>page.getByRole('dialog').getByRole('button',{name,exact:true}).click();
const rename=async(page,name)=>{const input=page.getByLabel('Request name',{exact:true});if(!await input.isVisible())await page.locator('.pp-proto-crumb .pp-editable-request-name').click();await input.fill(name);await input.press('Enter');};
const account={id:'11111111-1111-1111-1111-111111111111',displayName:'Protocol Tester',email:'test@example.invalid'};
const ws='22222222-2222-2222-2222-222222222222';
const empty=p=>({revision:0,document:JSON.stringify({version:1,protocol:p,requests:[],collections:[]})});
for(const writable of [true,false])test(`protocol Cloud storage is ${writable?'writable and revision guarded':'read-only for QA'}`,async({page,context})=>{
  let writes=0,conflict=false;const server=new Map(),archives=new Map();
  await context.addCookies([{name:'pakpost_dev_session',value:'fake-cookie',url:'http://127.0.0.1:4173'}]);
  await page.addInitScript(({id,ws})=>{const key=`pakpost_workspace_view_v1:${id}`;if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({scope:'workspace',workspaceId:ws}));},{id:account.id,ws});
  await context.route('**/api/**',async route=>{
    const path=new URL(route.request().url()).pathname,reply=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
    if(path==='/api/auth/session')return reply({authenticated:true,user:account,csrfToken:'test-proof',expiresAt:'2099-11-21T00:00:00Z'});
    if(path==='/api/auth/me')return reply(account);
    if(path==='/api/workspaces')return reply([{id:ws,name:'Protocol Workspace'}]);
    if(path==='/api/workspaces/capabilities')return reply({canCreateWorkspace:false});
    if(path===`/api/workspaces/${ws}/members`)return reply([{userId:account.id,roles:[writable?'TeamLead':'QA'],permissions:['collection.read','environment.read','request.execute',...(writable?['collection.write','environment.secret.read']:[])]}]);
    const revisionMatch=path.match(new RegExp(`^/api/workspaces/${ws}/protocol-libraries/(graphql|websocket|grpc|sse)/revisions(?:/(\\d+))?$`));
    if(revisionMatch){const p=revisionMatch[1],current=server.get(p),history=archives.get(p)||[];if(revisionMatch[2]){const snapshot=[current,...history].find(x=>x?.revision===Number(revisionMatch[2]));return snapshot?reply(snapshot):reply({},404);}return reply([...(current?[{revision:current.revision,current:true,archivedAt:null}]:[]),...history.map(x=>({revision:x.revision,current:false,archivedAt:'2026-12-23T00:00:00Z'}))]);}
    const match=path.match(new RegExp(`^/api/workspaces/${ws}/protocol-libraries/(graphql|websocket|grpc|sse)$`));
    if(match){const p=match[1],old=server.get(p)||empty(p);if(route.request().method()==='GET')return reply(old);writes++;if(!writable)return reply({},403);const body=route.request().postDataJSON();if(conflict||body.revision!==old.revision)return reply({},409);expect(JSON.parse(body.document).protocol).toBe(p);expect(body.document).not.toContain('literal-test-token');const next={revision:old.revision+1,document:body.document};if(old.revision)archives.set(p,[old,...(archives.get(p)||[])].slice(0,20));server.set(p,next);return reply(next);}
    if(/\/(collections|environments)$/.test(path))return reply([]);return reply({},404);
  });
  await page.goto('/');
  await expect(page.getByRole('combobox',{name:'Storage location for collections and environments'})).toContainText('Cloud Storage');
  await expect(page.locator('.pp-workspace-indicator')).toContainText('Protocol Workspace');
  const open=async(name)=>{await page.getByRole('navigation',{name:'Main modules'}).getByRole('button',{name,exact:true}).click();await expect(page.getByRole('heading',{name:`${name} Workbench`,exact:true})).toBeVisible();};
  await open('GraphQL');await expect(page.getByTitle(/Cloud revision 0 · Manual reload/)).toBeVisible();
  const save=page.getByRole('button',{name:'Save template',exact:true});
  if(!writable){await expect(save).toBeDisabled();await expect(page.getByRole('button',{name:'New collection',exact:true})).toBeDisabled();expect(writes).toBe(0);return;}
  await expect(save).toBeEnabled();await rename(page,'Cloud query');await page.getByLabel('Endpoint URL',{exact:true}).fill('https://example.test/graphql');
  await page.getByRole('button',{name:'Authorization',exact:true}).click();await page.getByRole('combobox',{name:'Auth type',exact:true}).click();await page.getByRole('option',{name:'Bearer Token',exact:true}).click();await page.getByLabel('Bearer token',{exact:true}).fill('literal-test-token');await save.click();await approve(page,'Save template');
  await expect(page.getByTitle(/Cloud revision 1 · Manual reload/)).toBeVisible();await expect(save).toBeDisabled();await expect(page.getByText(/Template saved to Cloud/)).toHaveCount(0);expect(writes).toBe(1);
  await open('WebSocket');await expect(page.getByTitle(/Cloud revision 0 · Manual reload/)).toBeVisible();await expect(page.getByRole('complementary',{name:'WebSocket Collections'}).getByText('Cloud query',{exact:true})).toHaveCount(0);
  await page.reload();await expect(page.getByRole('combobox',{name:'Storage location for collections and environments'})).toContainText('Cloud Storage');await open('GraphQL');await expect(page.getByTitle(/Cloud revision 1 · Manual reload/)).toBeVisible();
  await page.getByRole('complementary',{name:'GraphQL Collections'}).getByRole('button',{name:/My Collection/}).first().click();
  await page.getByRole('complementary',{name:'GraphQL Collections'}).getByRole('button',{name:'Cloud query',exact:true}).click();
  await rename(page,'Edited query');await page.keyboard.press('Control+s');await expect(page.getByRole('dialog')).toHaveCount(0);await expect(page.getByTitle(/Cloud revision 2 · Manual reload/)).toBeVisible();
  await page.getByTitle('Protocol library versions').click();const versions=page.getByRole('dialog',{name:'Library Version History'});await expect(versions).toBeVisible();await versions.getByRole('button',{name:/^v1/}).click();await expect(versions.getByText(/1 modified/)).toBeVisible();await versions.getByRole('checkbox').check();await versions.getByRole('button',{name:'Restore revision 1'}).click();await expect(versions).toHaveCount(0);await expect(page.getByTitle(/Cloud revision 3 · Manual reload/)).toBeVisible();
  const explorer=page.getByRole('complementary',{name:'GraphQL Collections'});await expect(explorer.getByRole('button',{name:'Cloud query',exact:true})).toBeVisible();await explorer.getByRole('button',{name:'Cloud query',exact:true}).click();
  await rename(page,'Conflicting query');conflict=true;await save.click();await expect(page.getByRole('dialog')).toHaveCount(0);await expect(page.getByRole('alert')).toContainText('changed on another device');await expect(save).toBeDisabled();await expect(page.getByRole('button',{name:'Rename '+'Conflicting query',exact:true})).toBeVisible();
  expect(await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('pakpost.protocol.templates.v1:')))).toEqual([]);
  await explorer.getByRole('button',{name:'Workspace settings',exact:true}).click();
  const groups=page.getByLabel('Protocol workspace collections',{exact:true});await expect(groups.getByLabel('GraphQL collections',{exact:true}).getByRole('button',{name:/My Collection/})).toBeVisible();
  await expect(groups.getByLabel('WebSocket collections',{exact:true})).toContainText('No collections yet.');
  await groups.getByLabel('GraphQL collections',{exact:true}).getByRole('button',{name:/My Collection/}).click();await expect(page.getByRole('heading',{name:'GraphQL Workbench',exact:true})).toBeVisible();
  conflict=false;await page.reload();await open('GraphQL');await expect(page.getByTitle(/Cloud revision 3 · Manual reload/)).toBeVisible();
  const cloudExplorer=page.getByRole('complementary',{name:'GraphQL Collections'});
  await cloudExplorer.getByRole('button',{name:/My Collection/}).first().click({button:'right'});await page.getByRole('menuitem',{name:'Variables',exact:true}).click();
  const settings=page.getByLabel('Collection settings: My Collection',{exact:true});await settings.getByRole('button',{name:'Add saved variable'}).click();await settings.getByLabel('Variable name 1').fill('demo_token');await settings.getByLabel('Secret demo_token').uncheck();await settings.getByLabel('Saved value of demo_token').fill('test-only-secret');await settings.getByRole('button',{name:'Save settings'}).click();await expect.poll(()=>server.get('graphql')?.revision).toBe(4);
  await expect(settings.getByRole('button',{name:'Save settings',exact:true})).toBeDisabled();
  await expect(settings.getByRole('alert')).toHaveCount(0);
  const stored=JSON.parse(server.get('graphql').document);expect(stored.version).toBe(5);expect(stored.collections[0].variables[0]).toEqual({key:'demo_token',value:'test-only-secret',isSecret:true});
  await page.reload();await open('GraphQL');await expect(page.getByTitle(/Cloud revision 4 · Manual reload/)).toBeVisible();
  await cloudExplorer.getByRole('button',{name:/My Collection/}).first().click({button:'right'});await page.getByRole('menuitem',{name:'Variables',exact:true}).click();await expect(settings.getByLabel('Saved value of demo_token')).toHaveValue('test-only-secret');
  // Both export paths use a fresh, default-off choice. No session override is exported.
  await settings.getByLabel('Session value of demo_token').fill('session-only-marker');await settings.getByRole('button',{name:'Apply session'}).click();
  await expect(settings.getByText(/Session values applied/)).toBeVisible();await page.getByRole('button',{name:'Close My Collection',exact:true}).click();
  await page.getByRole('navigation',{name:'Context panels'}).getByRole('button',{name:'Import / Export',exact:true}).click();
  for(const include of [false,true]){
    await page.getByRole('button',{name:'Export protocol collections',exact:true}).click();const dialog=page.getByRole('dialog',{name:'Export protocol collections'});const checkbox=dialog.getByLabel('Include secret variable values');await expect(checkbox).not.toBeChecked();if(include)await checkbox.check();const pending=page.waitForEvent('download');await dialog.getByRole('button',{name:'Export JSON',exact:true}).click();const output=await readFile(await (await pending).path(),'utf8');expect(output.includes('test-only-secret')).toBe(include);expect(output).not.toContain('session-only-marker');
  }


  // A context action must target the clicked saved request, even from a blank tab.
  await page.reload();await open('GraphQL');await expect(page.getByTitle(/Cloud revision 4 · Manual reload/)).toBeVisible();
  const root=cloudExplorer.getByRole('button',{name:/My Collection/}).first();if(await root.getAttribute('aria-expanded')==='false')await root.click();
  const request=cloudExplorer.getByRole('button',{name:'Cloud query',exact:true});
  await request.click({button:'right'});await page.getByRole('menuitem',{name:'Version history',exact:true}).click();
  await expect(versions.getByText('Request: Cloud query',{exact:true})).toBeVisible();
  const historyTab=page.getByRole('tab',{name:'Cloud query',exact:true});await expect(historyTab).toHaveAttribute('aria-selected','true');
  await versions.getByText('Close',{exact:true}).click();await expect(historyTab).toHaveAttribute('aria-selected','true');
  await request.click({button:'right'});await page.getByRole('menuitem',{name:'Version history',exact:true}).click();
  await expect(versions.getByText('Request: Cloud query',{exact:true})).toBeVisible();await expect(historyTab).toHaveCount(1);
  await versions.getByText('Close',{exact:true}).click();
  for(const [target,type,note] of [[root,'collection','# Collection notes'],[request,'request','# Request notes']]){
    await target.click({button:'right'});await page.getByRole('menuitem',{name:'Documentation',exact:true}).click();
    const dialog=page.getByRole('dialog',{name:`Documentation · ${type}`});await dialog.getByLabel('Documentation markdown').fill(note);
    await dialog.getByRole('button',{name:'Save documentation',exact:true}).click();await expect(dialog).toHaveCount(0);
  }
  await expect.poll(()=>server.get('graphql')?.revision).toBe(6);
  const documented=JSON.parse(server.get('graphql').document);expect(documented.version).toBe(6);expect(documented.collections[0].documentation).toBe('# Collection notes');expect(documented.requests[0].documentation).toBe('# Request notes');expect(documented.collections[0].variables[0].value).toBe('test-only-secret');
  await page.reload();await open('GraphQL');await expect(page.getByTitle(/Cloud revision 6 · Manual reload/)).toBeVisible();
  await root.click({button:'right'});await page.getByRole('menuitem',{name:'Documentation',exact:true}).click();
  await expect(page.getByLabel('Documentation markdown')).toHaveValue('# Collection notes');await page.getByRole('button',{name:'Cancel',exact:true}).click();
  if(await root.getAttribute('aria-expanded')==='false')await root.click();
  await request.click({button:'right'});await page.getByRole('menuitem',{name:'Version history',exact:true}).click();
  await versions.getByRole('button',{name:/^v2(?:\s|$)/}).click();
  await expect(versions.getByText('Request: Cloud query',{exact:true})).toBeVisible();
  await versions.getByRole('checkbox').check();await versions.getByRole('button',{name:'Restore revision 2',exact:true}).click();
  await expect(versions).toHaveCount(0);await expect(page.getByRole('tab',{name:'Edited query',exact:true})).toHaveAttribute('aria-selected','true');
  await expect(page.getByRole('tab',{name:'Untitled request',exact:true})).toBeVisible();await expect(save).toBeDisabled();
  await expect.poll(()=>server.get('graphql')?.revision).toBe(7);
  expect(JSON.parse(server.get('graphql').document).collections[0].documentation).toBe('# Collection notes');

});
