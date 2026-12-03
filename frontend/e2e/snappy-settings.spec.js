import {test,expect} from '@playwright/test';

test('settings navigation stays responsive and resets the details scroll',async({page})=>{
  await page.setViewportSize({width:1366,height:700});
  await page.goto('/');
  await page.getByRole('navigation',{name:'Main modules'}).getByRole('button',{name:'Settings',exact:true}).click();
  const nav=page.getByRole('navigation',{name:'Settings categories'});
  const details=page.locator('.pp-settings-details');
  await expect(details.getByRole('heading',{name:'Appearance',exact:true})).toBeVisible();
  await expect(nav.getByRole('button',{name:'Appearance',exact:true})).toHaveAttribute('aria-current','page');
  expect(await page.locator('.pp-settings-heading').evaluate(el=>getComputedStyle(el).animationName)).toBe('none');
  expect(await details.evaluate(el=>getComputedStyle(el).animationName)).toBe('none');
  await details.evaluate(el=>{el.scrollTop=el.scrollHeight;});
  for(const [button,heading] of [['Request layout','Request layout'],['Interceptor','Request Interceptor'],['Keyboard shortcuts','Keyboard shortcuts'],['Appearance','Appearance']]){
    await nav.getByRole('button',{name:button,exact:true}).click();
    await expect(nav.getByRole('button',{name:button,exact:true})).toHaveAttribute('aria-current','page');
    await expect(details.getByRole('heading',{name:heading,exact:true})).toBeVisible();
    expect(await details.evaluate(el=>el.scrollTop)).toBe(0);
  }
  const layout=nav.getByRole('button',{name:'Request layout',exact:true});
  await layout.hover();
  expect(await layout.evaluate(el=>getComputedStyle(el).transform)).toBe('none');
  await layout.click();
  await expect(details.getByRole('heading',{name:'Request layout',exact:true})).toBeVisible();
  const option=details.locator('.pp-settings-layouts button').first();
  await option.hover();
  expect(await option.evaluate(el=>getComputedStyle(el).transform)).toBe('none');
});

test('settings respects reduced motion and the user motion preference',async({page})=>{
  await page.goto('/');
  await page.getByRole('navigation',{name:'Main modules'}).getByRole('button',{name:'Settings',exact:true}).click();
  const nav=page.getByRole('navigation',{name:'Settings categories'});
  const motion=page.getByRole('checkbox',{name:'Enable interface animations'});
  await motion.uncheck();
  await nav.getByRole('button',{name:'Request layout',exact:true}).click();
  const title=page.locator('.pp-settings-details > h2');
  await expect(title).toHaveText('Request layout');
  expect(await title.evaluate(el=>getComputedStyle(el).animationName)).toBe('none');
  await nav.getByRole('button',{name:'Appearance',exact:true}).click();
  await motion.check();
  await page.emulateMedia({reducedMotion:'reduce'});
  await nav.getByRole('button',{name:'Request layout',exact:true}).click();
  expect(await title.evaluate(el=>getComputedStyle(el).animationName)).toBe('none');
  expect(await nav.getByRole('button',{name:'Request layout',exact:true}).evaluate(el=>getComputedStyle(el).transitionDuration)).toBe('0s');
});
