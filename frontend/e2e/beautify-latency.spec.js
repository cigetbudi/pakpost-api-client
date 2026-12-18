import {test, expect} from '@playwright/test';

test('request beautify does not wait for the typing latch', async ({page}) => {
  // Simulate WebView timer throttling.
  await page.addInitScript(() => {
    const original = window.setInterval.bind(window);

    window.setInterval = (callback, delay, ...args) =>
      original(callback, delay === 1 ? 100 : delay, ...args);
  });

  await page.goto('/');

  await page.locator('.pp-request-pane .pp-panel-tabs')
    .getByRole('button', {name: 'Body', exact: true})
    .click();

  const editor = page.locator('.pp-body-code .cm-content');
  const lines = editor.locator('.cm-line');
  const beautify = page.locator('.pp-body-toolbar').getByRole('button', {name: /Beautify/i});

  await editor.fill('{"name":"PakPost","version":"0.1.3"}');
  await beautify.click({timeout: 2000});

  await expect.poll(
    () => lines.allTextContents(),
    {timeout: 1500}
  ).toEqual([
    '{',
    '  "name": "PakPost",',
    '  "version": "0.1.3"',
    '}'
  ]);

  // Repeat immediately after another edit.
  await editor.fill('{   "name" : "PakPost", "active":true }');
  await beautify.click({timeout: 2000});

  await expect.poll(
    () => lines.allTextContents(),
    {timeout: 1500}
  ).toEqual([
    '{',
    '  "name": "PakPost",',
    '  "active": true',
    '}'
  ]);
});

test('request body tools share a right-aligned row above the editor and preserve comments', async ({page}) => {
  await page.setViewportSize({width:1600,height:1000});
  await page.goto('/');
  await page.locator('.pp-request-pane .pp-panel-tabs').getByRole('button',{name:'Body',exact:true}).click();
  const body=page.locator('.pp-request-pane .pp-body-code');
  const toolbar=page.locator('.pp-request-pane .pp-body-composer').getByRole('group',{name:'Request body editor tools'});
  const beautify=toolbar.getByRole('button',{name:/Beautify/i});
  const comment=toolbar.getByRole('button',{name:'Toggle comment selection'});
  const editor=body.locator('.cm-content');
  await expect(beautify).toBeVisible();
  await expect(comment).toBeVisible();
  await expect(body.locator('.pp-editor-comment')).toHaveCount(0);
  await expect(toolbar).toHaveCSS('justify-content', /^(flex-end|flow-end|end)$/);
  const [a,b,code]=await Promise.all([beautify.boundingBox(),comment.boundingBox(),editor.boundingBox()]);
  expect(a).not.toBeNull();expect(b).not.toBeNull();expect(code).not.toBeNull();
  expect(Math.abs(a.y-b.y)).toBeLessThan(2);
  expect(a.x+a.width).toBeLessThanOrEqual(b.x);
  expect(b.y+b.height).toBeLessThanOrEqual(code.y);
  await editor.fill('{"name":"PakPost"}');
  await editor.press('ControlOrMeta+a');
  await comment.click();
  await expect(editor.locator('.cm-line')).toHaveText('// {"name":"PakPost"}');
  await comment.click();
  await expect(editor.locator('.cm-line')).toHaveText('{"name":"PakPost"}');
  await beautify.click();
  await expect.poll(()=>editor.locator('.cm-line').allTextContents()).toEqual(['{','  "name": "PakPost"','}']);
  await page.locator('.pp-request-pane .pp-panel-tabs').getByRole('button',{name:'Pre-request',exact:true}).click();
  const script=page.getByRole('group',{name:'Script editor tools'});
  await expect(script.getByRole('button',{name:/Beautify/i})).toBeVisible();
  await expect(script.getByRole('button',{name:'Toggle comment selection'})).toBeVisible();
  await expect(script.getByRole('button',{name:/Check syntax/i})).toBeVisible();
});
