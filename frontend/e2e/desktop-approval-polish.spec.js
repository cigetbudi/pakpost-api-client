import {test,expect} from '@playwright/test';

test('desktop approval keeps inline emphasis and refreshes before approving',async({page})=>{
  let authenticated=false,approved=false;
  await page.route('**/api/auth/session',route=>route.fulfill({json:authenticated?{authenticated:true,user:{displayName:'Test user'},csrfToken:'test-csrf'}:{authenticated:false}}));
  await page.route('**/api/desktop-auth/approve',async route=>{
    expect(route.request().headers()['x-pakpost-csrf']).toBe('test-csrf');
    expect(route.request().postDataJSON()).toEqual({requestId:'a'.repeat(43)});
    approved=true;await route.fulfill({json:{}});
  });
  await page.goto('/desktop-connect?request='+'a'.repeat(43));
  const step=page.locator('.pp-desktop-approval-checklist.is-steps li').nth(2);
  await expect(step).toHaveText('Return here and press Check sign-in.');
  await expect(step.locator('strong')).toHaveCSS('display','inline');
  await expect(page.getByRole('status')).toHaveText('Sign-in required');
  authenticated=true;
  await page.getByRole('button',{name:'Check sign-in',exact:true}).click();
  await expect(page.getByRole('status')).toHaveText('Ready to approve');
  await page.getByRole('button',{name:'Approve desktop access'}).click();
  await expect(page.getByRole('heading',{name:'Desktop access approved'})).toBeVisible();
  expect(approved).toBe(true);
});

test('web appearance keeps browser-native zoom and existing editor preference',async({page})=>{
  await page.goto('/');
  await page.getByRole('button',{name:'Settings',exact:true}).click();
  const section=page.getByRole('region',{name:'Interface scale settings'});
  await expect(section).toContainText('built-in page zoom');
  await expect(section.getByRole('slider')).toHaveCount(0);
  await expect(page.getByRole('slider',{name:/Editor font size/})).toBeVisible();
});
