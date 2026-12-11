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


test('approval closes after five seconds and keeps a manual fallback if blocked',async({page})=>{
  await page.addInitScript(()=>{
    window.__closeCalls=0;
    window.close=()=>{window.__closeCalls++;};
  });
  await page.clock.install();
  await page.route('**/api/auth/session',route=>route.fulfill({json:{authenticated:true,user:{displayName:'Test user'},csrfToken:'test-csrf'}}));
  await page.route('**/api/desktop-auth/approve',route=>route.fulfill({json:{}}));
  await page.goto('/desktop-connect?request='+'a'.repeat(43));
  const approve=page.getByRole('button',{name:'Approve desktop access',exact:true});
  const countdown=page.locator('.pp-desktop-approval-countdown');
  await expect(approve).toBeEnabled();
  await page.clock.fastForward(6000);
  await expect(countdown).toHaveCount(0);
  expect(await page.evaluate(()=>window.__closeCalls)).toBe(0);
  await approve.click();
  await expect(countdown).toHaveText('This tab will close in 5 seconds.');
  await page.clock.runFor(1000);
  await expect(countdown).toHaveText('This tab will close in 4 seconds.');
  expect(await page.evaluate(()=>window.__closeCalls)).toBe(0);
  await page.clock.fastForward(4000);
  await expect(countdown).toHaveText('You can safely close this tab manually.');
  expect(await page.evaluate(()=>window.__closeCalls)).toBe(1);
  await page.clock.fastForward(6000);
  expect(await page.evaluate(()=>window.__closeCalls)).toBe(1);
  await expect(page.getByRole('heading',{name:'Desktop access approved'})).toBeVisible();
});

test('failed approval never closes the tab and manual close cancels countdown after retry',async({page})=>{
  let allowed=false;
  await page.addInitScript(()=>{
    window.__closeCalls=0;
    window.close=()=>{window.__closeCalls++;};
  });
  await page.clock.install();
  await page.route('**/api/auth/session',route=>route.fulfill({json:{authenticated:true,user:{displayName:'Test user'},csrfToken:'test-csrf'}}));
  await page.route('**/api/desktop-auth/approve',route=>allowed?route.fulfill({json:{}}):route.fulfill({status:403,json:{message:'Approval rejected'}}));
  await page.goto('/desktop-connect?request='+'a'.repeat(43));
  const approve=page.getByRole('button',{name:'Approve desktop access',exact:true});
  const countdown=page.locator('.pp-desktop-approval-countdown');
  await approve.click();
  await expect(page.getByRole('alert')).toHaveText('Approval rejected');
  await page.clock.fastForward(6000);
  await expect(countdown).toHaveCount(0);
  expect(await page.evaluate(()=>window.__closeCalls)).toBe(0);
  allowed=true;
  await approve.click();
  await expect(countdown).toBeVisible();
  await page.getByRole('button',{name:'Return to desktop',exact:true}).click();
  await expect(countdown).toHaveText('You can safely close this tab manually.');
  expect(await page.evaluate(()=>window.__closeCalls)).toBe(1);
  await page.clock.fastForward(6000);
  expect(await page.evaluate(()=>window.__closeCalls)).toBe(1);
});
