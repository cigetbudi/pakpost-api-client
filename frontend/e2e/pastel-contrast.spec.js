import {test,expect} from '@playwright/test';

const themes=['sakura','mint-mochi','peach-soda','ocean-candy','dreamy','rose-twilight',
  'midnight-mochi','sakura-night','blueberry-milk','matcha-latte','peach-eclipse','sleepy-ocean'];

// Measure actual computed colors, including color-mix() and transparent child
// backgrounds. Composite ancestor backgrounds before comparing the text.
async function readable(locator,minimum=4.5,property='color',pseudo=null){
  await expect(locator).toBeVisible();
  const ratio=await locator.evaluate((el,{property,pseudo})=>{
    const canvas=document.createElement('canvas');canvas.width=canvas.height=1;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    function rgba(color){ctx.clearRect(0,0,1,1);ctx.fillStyle='#000';ctx.fillStyle=color;ctx.fillRect(0,0,1,1);return Array.from(ctx.getImageData(0,0,1,1).data,v=>v/255);}
    const over=(fg,bg)=>fg.slice(0,3).map((v,i)=>v*fg[3]+bg[i]*(1-fg[3]));
    const luminance=rgb=>rgb.map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
    const backgrounds=[];
    for(let p=el;p;p=p.parentElement)backgrounds.push(rgba(getComputedStyle(p).backgroundColor));
    const bg=backgrounds.reverse().reduce((under,layer)=>over(layer,under),[1,1,1]);
    const fg=over(rgba(getComputedStyle(el,pseudo).getPropertyValue(property)),bg);
    const a=luminance(fg),b=luminance(bg);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
  },{property,pseudo});
  expect(ratio,`Contrast of ${locator}: ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(minimum);
}

for(const theme of themes){
  test(`readable selected cards and controls: ${theme}`,async({page})=>{
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.addInitScript(id=>localStorage.setItem('pakpost_theme',id),theme);
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-pp-pastel',theme);
    await page.getByRole('button',{name:'Settings',exact:true}).click();
    await page.getByRole('button',{name:'Interceptor',exact:true}).click();
    const cards=page.locator('.pp-extension-options>button');
    const browser=cards.filter({has:page.getByText('Browser',{exact:true})});
    await browser.click();
    await expect(browser).toHaveAttribute('aria-checked','true');
    await page.mouse.move(0,0);
    for(const card of await cards.all()){
      await readable(card.locator('strong'));
      await readable(card.locator('small'));
      await readable(card.locator('svg').first(),3);
      await card.hover();
      await readable(card.locator('strong'));
      await readable(card.locator('small'));
      await readable(card.locator('svg').first(),3);
    }
    const radio=browser.locator('.pp-extension-option-radio');
    await readable(radio,3,'border-top-color');
    await readable(radio,3,'background-color','::after');
    await page.getByRole('button',{name:'Request layout',exact:true}).click();
    const chosen=page.locator('.pp-settings-layouts button.chosen');
    await readable(chosen.locator('small'));
    await chosen.hover();
    await readable(chosen.locator('small'));
    await readable(page.locator('.pp-settings-categories button.selected'));
    await page.getByRole('button',{name:'Return to REST'}).click();
    const send=page.locator('.pp-send');
    await readable(send);await send.hover();await readable(send);
    await page.getByRole('button',{name:'API Workbench',exact:true}).click();
    const run=page.getByRole('button',{name:'Send to both environments'});
    await readable(run);await run.hover();await readable(run);
    await readable(page.locator('.pp-awx-nav button.active'));
  });
}
