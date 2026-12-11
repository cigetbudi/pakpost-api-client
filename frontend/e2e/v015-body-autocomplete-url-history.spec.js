import {test,expect} from '@playwright/test';
test('URL supports undo and redo without changing the active request',async({page})=>{
  await page.goto('/');
  const url=page.getByRole('textbox',{name:'Request URL',exact:true});
  await expect(url).toHaveValue('https://httpbin.org/get');
  const redo=process.platform==='darwin'?'Meta+Shift+z':'Control+y';
  await url.fill('https://example.test/first');
  await url.fill('https://example.test/second');
  await url.press('ControlOrMeta+z');await expect(url).toHaveValue('https://example.test/first');
  await url.press('ControlOrMeta+z');await expect(url).toHaveValue('https://httpbin.org/get');
  await url.press(redo);await expect(url).toHaveValue('https://example.test/first');
  await url.press(redo);await expect(url).toHaveValue('https://example.test/second');
});
test('body suggests and inserts a dynamic variable without duplicated braces',async({page})=>{
  await page.goto('/');
  await page.getByRole('button',{name:'Body',exact:true}).first().click();
  const editor=page.locator('.pp-request-pane .cm-content').first();
  await editor.fill('{"uuid": ""}');await editor.press('End');await editor.press('ArrowLeft');await editor.press('ArrowLeft');await editor.pressSequentially('{{$gu',{delay:40});
  const option=page.locator('.cm-tooltip-autocomplete [role="option"]').filter({hasText:'{{$guid}}'});
  await expect(option).toBeVisible();await option.click();
  await expect(editor).toHaveText('{"uuid": "{{$guid}}"}');
});
