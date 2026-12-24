import {test,expect} from '@playwright/test';

async function chooseAuth(page,label){
  await page.getByRole('combobox',{name:'Auth type',exact:true}).click();
  await page.getByRole('listbox',{name:'Auth type',exact:true}).getByRole('option',{name:label,exact:true}).click();
}
const credential=(page,label)=>page.getByLabel(label,{exact:true});
const eye=(page,verb,label)=>page.getByRole('button',{name:`${verb} ${label}`,exact:true});

for(const theme of ['dark','rose-twilight','sakura']){
  test(`long authorization credentials remain editable and private (${theme})`,async({page})=>{
    await page.addInitScript(id=>localStorage.setItem('pakpost_theme',id),theme);
    await page.goto('/');
    if(theme!=='dark')await expect(page.locator('html')).toHaveAttribute('data-pp-pastel',theme);
    await page.getByRole('button',{name:'Authorization',exact:true}).click();
    await chooseAuth(page,'Basic Auth');
    const username=credential(page,'Basic auth username');
    const password=credential(page,'Basic auth password');
    const long='Wi_mixed-1234567890_'.repeat(24);
    await expect(username).toHaveAttribute('type','text');
    await expect(password).toHaveAttribute('type','password');
    for(const field of [username,password]){
      await field.fill(long);await field.press('End');
      await expect(field).toHaveValue(long);
      expect(await field.evaluate(el=>el.scrollLeft)).toBeGreaterThan(0);
      expect(await field.evaluate(el=>getComputedStyle(el).color)).not.toBe('rgba(0, 0, 0, 0)');
      expect(await field.evaluate(el=>getComputedStyle(el,'::selection').color)).not.toBe('rgba(0, 0, 0, 0)');
      await expect(field.locator('..').locator('.pp-variable-highlight')).toHaveCount(0);
      await field.press('Home');await field.press('ArrowRight');await page.keyboard.insertText('X');
      await expect(field).toHaveValue(long.slice(0,1)+'X'+long.slice(1));
    }
    const current=await password.inputValue();
    await password.evaluate(el=>el.setSelectionRange(5,12));
    await eye(page,'Show','Basic auth password').click();
    await expect(password).toHaveAttribute('type','text');
    await expect(password).toHaveValue(current);
    expect(await password.evaluate(el=>[el.selectionStart,el.selectionEnd])).toEqual([5,12]);
    await eye(page,'Hide','Basic auth password').click();
    await expect(password).toHaveAttribute('type','password');
    await eye(page,'Hide','Basic auth username').click();
    await expect(username).toHaveAttribute('type','password');
    await eye(page,'Show','Basic auth username').click();
    await expect(username).toHaveAttribute('type','text');
    await chooseAuth(page,'Bearer Token');
    const token=credential(page,'Bearer token');
    await expect(token).toHaveAttribute('type','password');
    await token.fill(long);await eye(page,'Show','Bearer token').click();
    await expect(token).toHaveValue(long);await expect(token).toHaveAttribute('type','text');
    await token.fill('{{$gu');
    await page.getByRole('listbox',{name:'Variable suggestions'}).getByRole('option').filter({hasText:'{{$guid}}'}).click();
    await expect(token).toHaveValue('{{$guid}}');
    await token.blur();
    await expect(token.locator('..').locator('.pp-var-token')).toHaveText('{{$guid}}');
    await eye(page,'Hide','Bearer token').click();
    await expect(token.locator('..').locator('.pp-variable-highlight')).toHaveCount(0);
    await eye(page,'Show','Bearer token').click();
    await page.getByRole('button',{name:'Params',exact:true}).click();
    await page.getByRole('button',{name:'Authorization',exact:true}).click();
    await expect(token).toHaveAttribute('type','password');
    await expect(token).toHaveValue('{{$guid}}');
    await chooseAuth(page,'API Key');
    const key=credential(page,'API key name'),value=credential(page,'API key value');
    await expect(key).toHaveAttribute('type','text');await expect(value).toHaveAttribute('type','password');
    await key.fill('X-Test-Key');await value.fill(long);
    await eye(page,'Hide','API key name').click();await expect(key).toHaveAttribute('type','password');
    await eye(page,'Show','API key value').click();await expect(value).toHaveAttribute('type','text');await expect(value).toHaveValue(long);
    await eye(page,'Hide','API key value').click();await expect(value).toHaveAttribute('type','password');
  });
}
