import {test,expect} from '@playwright/test';

test('split controls are disabled in focused panels and restore saved layout',async({page})=>{
  await page.setViewportSize({width:1600,height:1000});
  await page.goto('/');
  // FastTooltip migrates title to aria-label/data-pp-tip on hover or focus.
  // The accessible name survives both states; a title-only locator does not.
  const controls=page.locator('.pp-layout-actions');
  const horizontal=controls.getByRole('button',{name:'Request above response',exact:true});
  const vertical=controls.getByRole('button',{name:'Request to left of response',exact:true});
  const panes=page.locator('.pp-panes');
  const expectDisabled=async()=>{
    await expect(horizontal).toBeVisible();
    await expect(vertical).toBeVisible();
    await expect(horizontal).toBeDisabled();
    await expect(vertical).toBeDisabled();
  };
  const expectRestored=async()=>{
    await expect(horizontal).toBeEnabled();
    await expect(vertical).toBeEnabled();
    await expect(panes).toHaveClass(/pp-response-expanded/);
    await expect(panes).toHaveClass(/pp-vertical/);
  };
  await vertical.click();
  await expectRestored();
  await page.getByRole('button',{name:'Focus request',exact:true}).click();
  await expect(panes).toHaveClass(/pp-response-collapsed/);
  await expectDisabled();
  await page.getByRole('button',{name:'Restore request and response',exact:true}).click();
  await expectRestored();
  await page.getByRole('button',{name:'Maximize response panel',exact:true}).click();
  await expect(panes).toHaveClass(/pp-response-maximized/);
  await expectDisabled();
  await page.getByRole('button',{name:'Restore response panel',exact:true}).click();
  await expectRestored();
  const responseToggle=page.locator('.pp-response-toggle');
  await responseToggle.click();
  await expect(responseToggle).toHaveAttribute('aria-expanded','false');
  await expectDisabled();
  await responseToggle.click();
  await expectRestored();
  await horizontal.click();
  await expect(panes).toHaveClass(/pp-horizontal/);
  await page.locator('.pp-request-pane').getByRole('button',{name:'Body',exact:true}).click();
  await expect(page.locator('.pp-request-body')).toBeVisible();
  await expect(page.locator('.pp-response-body')).toBeVisible();
  const padding=async selector=>page.locator(selector).evaluate(node=>getComputedStyle(node).padding);
  expect(await padding('.pp-request-body')).toBe(await padding('.pp-response-body'));
});
