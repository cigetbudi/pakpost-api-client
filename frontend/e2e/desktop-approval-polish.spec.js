import {test,expect} from '@playwright/test';

test('desktop approval refreshes session and requires explicit approval',async({page})=>{
  const requestId='a'.repeat(43);
  let authenticated=false,approvals=0,sessionChecks=0;
  // Isolate the provider UI; this case tests refresh/approval, not Google itself.
  await page.addInitScript(()=>{
    window.google={accounts:{id:{initialize(){},renderButton(container){
      const button=document.createElement('button');button.textContent='Mock Google sign-in';
      container.append(button);
    }}}};
  });
  await page.route('**/api/auth/session',route=>{
    sessionChecks++;
    return route.fulfill({json:authenticated?{authenticated:true,user:{displayName:'Test user'},csrfToken:'test-csrf'}:{authenticated:false}});
  });
  await page.route('**/api/desktop-auth/approve',async route=>{
    expect(route.request().method()).toBe('POST');
    expect(route.request().headers()['x-pakpost-csrf']).toBe('test-csrf');
    expect(route.request().postDataJSON()).toEqual({requestId});
    approvals++;await route.fulfill({json:{}});
  });
  await page.goto('/desktop-connect?request='+requestId);
  const status=page.locator('.pp-desktop-approval-status');
  const refresh=page.getByRole('button',{name:'Refresh session',exact:true});
  const approve=page.getByRole('button',{name:'Approve desktop access',exact:true});
  await expect(page.getByRole('heading',{name:'Sign in to connect',exact:true})).toBeVisible();
  await expect.poll(()=>sessionChecks).toBeGreaterThan(0);
  await expect(status).toHaveText('Sign-in required');
  await expect(refresh).toBeEnabled();
  await expect(approve).toHaveCount(0);
  expect(approvals).toBe(0);
  const beforeRefresh=sessionChecks;
  authenticated=true;
  await refresh.click();
  await expect(status).toHaveText('Ready to approve');
  expect(sessionChecks).toBeGreaterThan(beforeRefresh);
  await expect(page.getByText('Test user',{exact:true})).toBeVisible();
  await expect(approve).toBeEnabled();
  expect(approvals).toBe(0);
  await approve.click();
  await expect(page.getByRole('heading',{name:'Desktop access approved'})).toBeVisible();
  await expect(status).toHaveText('Approved');
  expect(approvals).toBe(1);
});

test('web appearance keeps browser-native zoom and existing editor preference',async({page})=>{
  await page.goto('/');
  await page.getByRole('button',{name:'Settings',exact:true}).click();
  const section=page.getByRole('region',{name:'Interface scale settings'});
  await expect(section).toContainText('built-in page zoom');
  await expect(section.getByRole('slider')).toHaveCount(0);
  await expect(page.getByRole('slider',{name:/Editor font size/})).toBeVisible();
});
