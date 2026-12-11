import {test,expect} from '@playwright/test';
const avatarUrl='https://lh3.googleusercontent.com/pakpost-test-avatar';
const user={id:'test-user',displayName:'Test User',email:'test@example.test'};
const requestId='a'.repeat(43);
for(const mode of ['photo','missing','failed','untrusted']){
  test(`desktop approval avatar: ${mode}`,async({page})=>{
    let fetched=0;
    const candidate=mode==='missing'?null:mode==='untrusted'?'https://example.test/untrusted-avatar':avatarUrl;
    await page.route('**/api/auth/session',route=>route.fulfill({json:{authenticated:true,user:{...user,avatarUrl:candidate},csrfToken:'test-csrf'}}));
    await page.route(avatarUrl,route=>{fetched++;return mode==='failed'?route.fulfill({status:404,body:''}):route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="blue"/></svg>'});});
    await page.route('https://example.test/untrusted-avatar',route=>{fetched++;return route.abort();});
    await page.goto(`/desktop-connect?request=${requestId}`);
    const avatar=page.locator('.pp-desktop-approval-avatar');
    await expect(page.getByRole('button',{name:'Approve desktop access'})).toBeEnabled();
    if(mode==='photo'){
      const image=avatar.locator('img');
      await expect(image).toHaveAttribute('src',avatarUrl);
      await expect.poll(()=>image.evaluate(el=>el.complete&&el.naturalWidth>0)).toBe(true);
      await expect(image).toHaveAttribute('referrerpolicy','no-referrer');
    }else{
      await expect(avatar).toHaveText('TU');
      await expect(avatar.locator('img')).toHaveCount(0);
    }
    expect(fetched).toBe(['photo','failed'].includes(mode)?1:0);
  });
}
