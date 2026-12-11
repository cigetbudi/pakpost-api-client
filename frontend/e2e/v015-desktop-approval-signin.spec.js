import {test,expect} from '@playwright/test';

test('direct Google login stays on approval page and does not automatically approve',async({page})=>{
  const requestId='a'.repeat(43),user={id:'test-user',displayName:'Test User',email:'test@example.test'};
  let signedIn=false,approvals=0;
  await page.addInitScript(()=>{
    let callback;
    window.google={accounts:{id:{initialize(options){callback=options.callback;},renderButton(container){
      const button=document.createElement('button');button.textContent='Mock Google sign-in';
      button.onclick=()=>callback({credential:'test-google-credential'});container.append(button);
    }}}};
  });
  await page.route('**/api/auth/session',route=>route.fulfill({json:{authenticated:signedIn,user:signedIn?user:null,csrfToken:signedIn?'test-csrf':null}}));
  await page.route('**/api/auth/google',async route=>{
    expect(route.request().postDataJSON()).toEqual({credential:'test-google-credential'});
    signedIn=true;await route.fulfill({json:{user,csrfToken:'test-csrf'}});
  });
  await page.route('**/api/desktop-auth/approve',async route=>{
    approvals++;expect(route.request().headers()['x-pakpost-csrf']).toBe('test-csrf');
    expect(route.request().postDataJSON()).toEqual({requestId});await route.fulfill({json:{}});
  });
  await page.goto(`/desktop-connect?request=${requestId}`);
  await expect(page.getByRole('heading',{name:'Sign in to connect'})).toBeVisible();
  await expect(page.getByRole('button',{name:'Refresh session',exact:true})).toBeEnabled();
  await expect(page.getByRole('link',{name:'Open PakPost login'})).toHaveCount(0);
  test.skip(await page.getByText('Google sign-in is not configured on this PakPost instance.',{exact:false}).isVisible(),'Set VITE_GOOGLE_CLIENT_ID in the test frontend build to exercise mocked Google sign-in.');
  await page.getByRole('button',{name:'Mock Google sign-in'}).click();
  await expect(page.getByText('Test User',{exact:true})).toBeVisible();
  const approve=page.getByRole('button',{name:'Approve desktop access'});
  await expect(approve).toBeEnabled();expect(approvals).toBe(0);
  expect(new URL(page.url()).pathname).toBe('/desktop-connect');
  await approve.click();await expect(page.getByRole('heading',{name:'Desktop access approved'})).toBeVisible();expect(approvals).toBe(1);
});
