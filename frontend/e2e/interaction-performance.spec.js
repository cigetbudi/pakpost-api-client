import {test,expect} from '@playwright/test';

test('frequent menus and tab changes have no entrance fade or delayed hover',async({page})=>{
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/');
  await page.evaluate(()=>{
    const collection={id:'motion-col',name:'Motion test',variables:[],folderDocs:{},requests:[{id:'motion-req',name:'Test request',requestName:'Test request',method:'GET',url:'https://example.test/',folderPath:[],responseExamples:[]}]};
    sessionStorage.setItem('pakpost_v5_collections_live',JSON.stringify({version:1,collections:[collection]}));
  });
  await page.reload();
  const action=page.getByRole('button',{name:'Actions for collection Motion test',exact:true});
  await action.click();
  const menu=page.locator('.pp-collection-popup');
  await expect(menu).toBeVisible();
  expect(await menu.evaluate(el=>getComputedStyle(el).animationName)).toBe('none');
  expect(await menu.getByRole('menuitem').first().evaluate(el=>getComputedStyle(el).transitionDuration)).toBe('0s');
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await page.getByTitle('New request tab',{exact:true}).click();
  const tabs=page.getByRole('tablist',{name:'Open requests'}).getByRole('tab');
  await expect(tabs).toHaveCount(2);
  await tabs.first().click();
  await expect(tabs.first()).toHaveAttribute('aria-selected','true');
  const tester=page.locator('.pp-tester');
  await expect(tester).toBeVisible();
  expect(await tester.evaluate(el=>getComputedStyle(el).animationName)).toBe('none');
  await tabs.first().click({button:'right'});
  const tabMenu=page.locator('.pp-tab-context');
  await expect(tabMenu).toBeVisible();
  expect(await tabMenu.evaluate(el=>getComputedStyle(el).animationName)).toBe('none');
  await page.keyboard.press('Escape');
  await expect(tabMenu).toHaveCount(0);
});

test('body validation remains correct after editing and switching tabs',async({page})=>{
  await page.goto('/');
  const bodyTab=page.locator('.pp-request-pane .pp-panel-tabs').getByRole('button',{name:'Body',exact:true});
  await bodyTab.click();
  const editor=page.locator('.pp-body-code .cm-content');
  const diagnostic=page.locator('.pp-body-code .pp-inline-validation');
  await editor.fill('{"name":');
  await expect(diagnostic).toBeVisible();
  await editor.fill('{"name":"PakPost"}');
  await expect(diagnostic).toHaveCount(0);
  await page.getByTitle('New request tab',{exact:true}).click();
  const tabs=page.getByRole('tablist',{name:'Open requests'}).getByRole('tab');
  await tabs.first().click();
  await expect(editor).toContainText('{"name":"PakPost"}');
  await expect(diagnostic).toHaveCount(0);
});
