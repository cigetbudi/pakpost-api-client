import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { localStorage.clear(); sessionStorage.clear(); });
});

test('inline request rename allows a completely empty draft before commit', async ({ page }) => {
  await page.goto('/');
  const name = page.locator('.pp-editable-request-name');
  const input = page.getByRole('textbox', { name: 'Request name', exact: true });
  await expect(name).toHaveText('Untitled Request');
  await name.click();
  await input.press('End');
  for (let i = 0; i < 'Untitled Request'.length; i++) await input.press('Backspace');
  await expect(input).toHaveValue('');
  await input.pressSequentially('QA renamed');
  await input.press('Enter');
  await expect(name).toHaveText('QA renamed');
  await name.click();
  await input.fill('');
  await input.press('Enter');
  await expect(name).toHaveText('QA renamed');
  await name.click();
  await input.fill('Discard me');
  await input.press('Escape');
  await expect(name).toHaveText('QA renamed');
  await expect(page.locator('.pp-tab-name').first()).toHaveText('QA renamed');
});

for (const theme of ['light', 'dark', 'oled']) {
  test(`selection is visible in native inputs, variable inputs and CodeMirror (${theme})`, async ({ page }) => {
    // Exercise the CSS cascade for every theme without relying on persisted settings.
    await page.goto('/');
    await page.evaluate(theme => { document.documentElement.dataset.theme = theme; }, theme);
    const url = page.getByRole('textbox', { name: 'Request URL', exact: true });
    await url.fill('https://httpbin.org/get');
    await url.selectText();
    const overlayColor = theme === 'light' ? 'rgb(185, 211, 251)' : 'rgb(49, 87, 143)';
    expect(await url.evaluate(el => getComputedStyle(el, '::selection').backgroundColor)).toBe(overlayColor);
    expect(await url.evaluate(el => getComputedStyle(el, '::selection').color)).toBe('rgba(0, 0, 0, 0)');
    await page.locator('.pp-editable-request-name').click();
    const name = page.getByRole('textbox', { name: 'Request name', exact: true });
    expect(await name.evaluate(el => getComputedStyle(el, '::selection').backgroundColor)).toBe('rgb(40, 93, 204)');
    await name.press('Escape');
    await page.locator('.pp-request-pane .pp-panel-tabs').getByRole('button', { name: 'Body', exact: true }).click();
    const content = page.locator('.pp-request-pane .cm-content').first();
    await content.fill('{"hello":"world"}');
    await content.press('ControlOrMeta+a');
    const selection = page.locator('.pp-request-pane .cm-editor.cm-focused .cm-selectionBackground').first();
    await expect(selection).toBeVisible();
    await expect(selection).toHaveCSS('background-color', overlayColor);
    await url.click();
    await expect(page.locator('.pp-request-pane .cm-selectionBackground').first()).toHaveCSS('background-color', theme === 'light' ? 'rgb(208, 223, 245)' : 'rgb(41, 68, 106)');
  });
}
