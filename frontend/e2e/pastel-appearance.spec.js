import {test,expect} from '@playwright/test';

// Guest-only UI checks; never send a request or need production credentials.
test('pastel theme switches instantly, persists, and can return to classic',async({page})=>{
  await page.goto('/');
  const root=page.locator('html');
  await page.getByRole('button',{name:'Settings',exact:true}).click();
  const themes=page.getByRole('radiogroup',{name:'Color theme'});
  await expect(themes.getByRole('radio')).toHaveCount(15);
  await expect(themes.getByRole('region',{name:'Light Pastel Collection'}).getByRole('radio')).toHaveCount(4);
  await expect(themes.getByRole('region',{name:'Dark Pastel Collection'}).getByRole('radio')).toHaveCount(8);
  await themes.getByRole('radio',{name:/Mint Mochi/}).click();
  await expect(root).toHaveAttribute('data-theme','light');
  await expect(root).toHaveAttribute('data-pp-pastel','mint-mochi');
  await themes.getByRole('radio',{name:/Blueberry Milk/}).click();
  await expect(root).toHaveAttribute('data-theme','dark');
  await expect(root).toHaveAttribute('data-pp-pastel','blueberry-milk');
  await page.getByRole('button',{name:'Return to REST'}).click();
  await expect(page.locator('.pp-send')).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>localStorage.getItem('pakpost_theme'))).toBe('blueberry-milk');
  await page.reload();
  await expect(root).toHaveAttribute('data-pp-pastel','blueberry-milk');
  await page.getByRole('button',{name:'Settings',exact:true}).click();
  await themes.getByRole('radio',{name:/AMOLED/}).click();
  await expect(root).toHaveAttribute('data-theme','oled');
  await expect(root).not.toHaveAttribute('data-pp-pastel',/./);
});

test('pastel decoration and motion options apply without touching the request',async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.goto('/');
  await page.getByRole('button',{name:'Settings',exact:true}).click();
  await page.getByRole('radio',{name:/Midnight Mochi/}).click();
  const root=page.locator('html');
  await page.getByLabel('Ambient animations (optional)',{exact:true}).check();
  await page.getByLabel('Animation speed').selectOption('fast');
  await expect(root).toHaveAttribute('data-pp-ambient','fast');
  await page.getByRole('button',{name:'Return to REST'}).click();
  const empty=page.locator('.pp-response-empty');
  await expect(empty).toBeVisible();
  await expect.poll(()=>empty.evaluate(el=>getComputedStyle(el,'::before').animationName)).toBe('none');
  await expect.poll(()=>empty.evaluate(el=>getComputedStyle(el,'::after').animationName)).toBe('none');
  await expect.poll(()=>empty.evaluate(el=>getComputedStyle(el,'::before').content)).toBe('""');
  await page.getByRole('button',{name:'Settings',exact:true}).click();
  await page.getByLabel('Decorative backgrounds',{exact:true}).uncheck();
  await expect(root).toHaveAttribute('data-pp-ambient','off');
  await page.getByRole('button',{name:'Return to REST'}).click();
  await expect.poll(()=>empty.evaluate(el=>getComputedStyle(el,'::before').content)).toBe('none');
  await expect(page.locator('.pp-send')).toHaveCSS('background-image','none');
  await page.reload();
  await expect(root).toHaveAttribute('data-pp-decor','off');
  await expect(root).not.toHaveAttribute('data-pp-gradient',/./);
});

test('pastel preserves stacked REST geometry and right context panel',async({page})=>{
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/');
  const panel=page.locator('.pp-explorer');
  if(!await panel.isVisible()) await page.getByRole('button',{name:'Collections',exact:true}).click();
  await expect(panel).toBeVisible();
  const selectors=['.pp-request-pane','.pp-response-pane','.pp-explorer','.pp-module-rail','.pp-top'];
  const geometry=()=>Promise.all(selectors.map(s=>page.locator(s).boundingBox()));
  const before=await geometry();
  expect(before[0].y).toBeLessThan(before[1].y);
  expect(before[2].x).toBeGreaterThan(before[0].x);
  await page.getByRole('button',{name:'Settings',exact:true}).click();
  await page.getByRole('radio',{name:'Peach Soda',exact:false}).click();
  await page.getByRole('button',{name:'Return to REST'}).click();
  await expect(page.locator('.pp-send')).toHaveCSS('background-image','none');
  await expect(panel).toBeVisible();
  const after=await geometry();
  for(let i=0;i<before.length;i++)for(const k of ['x','y','width','height'])expect(Math.abs(after[i][k]-before[i][k])).toBeLessThanOrEqual(2);
  const params=page.locator('.pp-request-body');
  await expect(params).toHaveAttribute('data-pp-empty-params','true');
  await page.getByRole('textbox',{name:'Query key',exact:true}).fill('demo');
  await expect(params).not.toHaveAttribute('data-pp-empty-params','true');
});

// Distinct composition per surface; never mirror or tile the same scene.
test('pastel backdrops use different assets per surface and animate only floating accents',async({page})=>{
  await page.setViewportSize({width:1440,height:900});
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.goto('/');
  await page.getByRole('button',{name:'Settings',exact:true}).click();
  await page.getByRole('radio',{name:/Blueberry Milk/}).click();
  await page.getByLabel('Decorative backgrounds',{exact:true}).check();
  await page.getByLabel('Ambient animations (optional)',{exact:true}).check();
  await page.getByLabel('Animation speed').selectOption('fast');
  await page.getByRole('button',{name:'Return to REST'}).click();
  const scene=page.locator('.pp-response-empty');
  await expect(scene).toBeVisible();
  await expect.poll(()=>scene.evaluate(el=>getComputedStyle(el,'::before').backgroundImage)).toContain('blueberry-milk-story.svg');
  await expect.poll(()=>scene.evaluate(el=>getComputedStyle(el,'::after').backgroundImage)).toContain('blueberry-milk-float.svg');
  await expect.poll(()=>scene.evaluate(el=>getComputedStyle(el,'::before').animationName)).toBe('none');
  await expect.poll(()=>scene.evaluate(el=>getComputedStyle(el,'::after').animationName)).toBe('pp-pastel-float');
  await expect(page.locator('.pp-top')).toHaveCSS('background-image',/blueberry-milk-header\.svg/);
  await expect(page.locator('.pp-module-rail')).not.toHaveCSS('background-image',/pastel-backdrops/);
  await expect(page.locator('.pp-global-footer')).not.toHaveCSS('background-image',/pastel-backdrops/);
});

test('pastel colors reach lazy Tools and return to classic',async({page})=>{
  await page.goto('/');
  await page.getByRole('button',{name:'Settings',exact:true}).click();
  await page.getByRole('radio',{name:/Blueberry Milk/}).click();
  const selected=page.locator('.pp-settings-categories button.selected');
  await expect(selected).toHaveCSS('background-color','rgb(240, 165, 216)');
  await page.getByRole('button',{name:'Return to REST'}).click();
  await page.getByRole('button',{name:'API Workbench',exact:true}).click();
  const run=page.getByRole('button',{name:'Send to both environments'});
  await expect(run).toHaveCSS('background-color','rgb(157, 174, 248)');
  await expect(run).toHaveCSS('color','rgb(32, 36, 50)');
  await run.hover();
  await expect(run).toHaveCSS('background-color','rgb(240, 165, 216)');
  await expect(run).toHaveCSS('background-image','none');
  await page.getByRole('button',{name:'Settings',exact:true}).click();
  await page.getByRole('radio',{name:/AMOLED/}).click();
  await expect(page.locator('html')).not.toHaveAttribute('data-pp-pastel',/./);
  await page.getByRole('button',{name:'Return to REST'}).click();
  await page.getByRole('button',{name:'API Workbench',exact:true}).click();
  await expect(run).not.toHaveCSS('background-color','rgb(157, 174, 248)');
});
