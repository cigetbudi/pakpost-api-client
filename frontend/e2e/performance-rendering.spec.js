import {test,expect} from '@playwright/test';
test('rendering preference toggles and persists without changing graphics policy on web',async({page})=>{
  await page.goto('/');
  await page.getByRole('navigation',{name:'Main modules'}).getByRole('button',{name:'Settings',exact:true}).click();
  await page.getByRole('navigation',{name:'Settings categories'}).getByRole('button',{name:'Performance & rendering',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Performance & rendering',exact:true})).toBeVisible();
  const group=page.getByRole('group',{name:'Explorer rendering mode'});
  await group.getByRole('button',{name:'Standard',exact:true}).click();
  await expect(page.locator('html')).toHaveAttribute('data-pp-explorer-rendering','standard');
  await expect(group.getByRole('button',{name:'Standard',exact:true})).toHaveAttribute('aria-pressed','true');
  await expect(page.getByRole('button',{name:'Prefer GPU',exact:true})).toHaveCount(0);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-pp-explorer-rendering','standard');
  await page.getByRole('navigation',{name:'Main modules'}).getByRole('button',{name:'Settings',exact:true}).click();
  await page.getByRole('navigation',{name:'Settings categories'}).getByRole('button',{name:'Performance & rendering',exact:true}).click();
  await group.getByRole('button',{name:'Optimized',exact:true}).click();
  await expect(page.locator('html')).toHaveAttribute('data-pp-explorer-rendering','optimized');
});
