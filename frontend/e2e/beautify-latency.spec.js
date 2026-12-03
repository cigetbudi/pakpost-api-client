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
