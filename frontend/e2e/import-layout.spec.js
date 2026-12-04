import {test,expect} from '@playwright/test';

// Production CSS regression: short viewport must not shrink the editor's
// outer box below its contents or cover either import button.
test('Import editor follows content without overlapping import actions', async ({page}) => {
  await page.emulateMedia({reducedMotion: 'reduce'});
  await page.setViewportSize({width: 1440, height: 900});
  await page.goto('/');
  await page.getByRole('navigation',{name:'Context panels'}).getByRole('button',{name:'Import / Export',exact:true}).click();
  const panel = page.locator('.pp-exchange-panel');
  const shell = panel.locator('.pp-highlighted-import');
  const editor = shell.locator('.cm-content');
  const actions = panel.locator('.pp-side-actions').filter({
    has: page.getByRole('button',{name:'Import preview',exact:true})
  });
  const choose = panel.locator('label.pp-collection-file-picker');
  const paste = panel.getByRole('button',{name:'Import preview',exact:true});
  await expect(editor).toBeVisible();
  const verify = async (stage) => {
    let latest;
    try {
    await expect.poll(async () => (latest = await shell.evaluate(el => {
      const box = el.getBoundingClientRect();
      const inner = el.querySelector('.pp-editor-wrap').getBoundingClientRect();
      const cm = el.querySelector('.cm-editor').getBoundingClientRect();
      const next = el.nextElementSibling.getBoundingClientRect();
      const parent = el.parentElement;
      const css = getComputedStyle(parent);
      const contentWidth = parent.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight);
      return {
        actionsBelow: box.bottom <= next.top + 1,
        wrapperContained: inner.top >= box.top - 1 && inner.bottom <= box.bottom + 1,
        editorContained: cm.top >= box.top - 1 && cm.bottom <= box.bottom + 1,
        widthContained: box.width <= contentWidth + 1,
        // Keep numeric evidence in the failure output instead of a bare boolean.
        metrics: {panelDisplay: css.display, panelWidth: parent.clientWidth,
          contentWidth, boxWidth: box.width, boxHeight: box.height,
          wrapperHeight: inner.height, editorHeight: cm.height,
          actionGap: next.top - box.bottom,
          wrapperOverflow: inner.bottom - box.bottom,
          editorOverflow: cm.bottom - box.bottom}
      };
    })), {message: `Import layout: ${stage}, ${JSON.stringify(page.viewportSize())}`}).toMatchObject({
      actionsBelow: true, wrapperContained: true, editorContained: true, widthContained: true
    });
    } catch (error) {
      console.error('LAYOUT DIAGNOSTICS:', JSON.stringify(latest, null, 2));
      throw error;
    }
    await actions.scrollIntoViewIfNeeded();
    await expect(actions).toBeVisible();
    await choose.scrollIntoViewIfNeeded();
    await expect(choose).toBeVisible();
    await choose.click({trial:true});
  };
  for (const [width,height] of [[1440,900],[1366,768],[1024,600],[900,600]]) {
    await page.setViewportSize({width,height});

    // PakPost closes the context panel when entering
    // the narrow viewport breakpoint.
    if (width <= 960) {
      await expect(page.locator('.pp-main-frame'))
        .toHaveClass(/pp-navigator-collapsed/);

      await page.getByRole('navigation', {
        name: 'Context panels'
      }).getByRole('button', {
        name: 'Import / Export',
        exact: true
      }).click();
    }

    await expect(editor).toBeVisible();
    await verify('empty editor');
  }
  await editor.fill('curl https://example.invalid');
  await expect(paste).toBeEnabled();
  await verify('short cURL');
  await paste.click({trial:true});
  await editor.fill(JSON.stringify({
    info:{name:'Large import fixture',schema:'https://schema.getpostman.com/json/collection/v2.1.0/collection.json'},
    item:Array.from({length:300},(_,i)=>({
      name:'Example '+i,request:{method:'GET',header:[],url:'https://example.invalid/'+i}
    }))
  },null,2));
  await expect(paste).toBeEnabled();
  await verify('long JSON');
  await paste.click({trial:true});
  // The tests only check layout and clickability; never actually send or import.
});
