import {test,expect,type Page} from '@playwright/test';

async function noHorizontalOverflow(page:Page) {
  expect(await page.evaluate(()=>{
    const panels=[document.documentElement,...document.querySelectorAll<HTMLElement>('.settings-content,.sidebar,.assistant-panel')];
    return panels.every(el=>el.scrollWidth<=el.clientWidth+1);
  })).toBe(true);
}

// Logical viewports derived from a 1280x720 display with a 680px work area.
// deviceScaleFactor simulates output density; it is not native Windows DPI UAT.
for(const {scale,orbHeight,settingsWidth,settingsHeight} of [
  {scale:1,orbHeight:580,settingsWidth:800,settingsHeight:640},
  {scale:1.25,orbHeight:512,settingsWidth:720,settingsHeight:504},
  {scale:1.5,orbHeight:421,settingsWidth:600,settingsHeight:421},
]){
  test.describe('simulated '+scale*100+'% display',()=>{
    test.use({deviceScaleFactor:scale,viewport:{width:400,height:orbHeight}});
    test('orb composer and hold-to-talk remain in the viewport',async({page},info)=>{
      await page.goto('/');
      await expect(page.getByRole('button',{name:'Hold to talk'})).toBeInViewport({ratio:.9});
      await expect(page.getByRole('textbox',{name:'Type a message'})).toBeInViewport({ratio:.9});
      await expect(page.getByRole('button',{name:'Send message'})).toBeInViewport({ratio:.9});
      await noHorizontalOverflow(page);
      const hint=page.locator('.empty-chat p');
      if(await hint.isVisible())await expect(hint).toBeInViewport({ratio:1});
      expect(await page.evaluate(()=>document.documentElement.scrollHeight<=innerHeight+1)).toBe(true);
      await page.screenshot({path:info.outputPath('orb.png'),animations:'disabled'});
      const collapse=page.getByRole('button',{name:'Collapse'});
      await expect(collapse).toHaveAttribute('aria-expanded','true');
      await collapse.click();
      await expect(page.getByRole('button',{name:'Expand'})).toHaveAttribute('aria-expanded','false');
      await expect(page.getByText('How can I help?')).toBeHidden();
      await page.getByRole('button',{name:'Expand'}).click();
      await expect(page.getByText('How can I help?')).toBeVisible();
    });
    test('settings navigation and save status remain accessible',async({page},info)=>{
      await page.setViewportSize({width:settingsWidth,height:settingsHeight});
      await page.goto('/?settings=1');
      const nav=page.getByRole('navigation',{name:'Settings sections'});
      await expect(nav.getByRole('button',{name:'Config',exact:true})).toBeEnabled();
      // The fixed save footer reserves space; it must never cover a form control.
      const content=page.locator('.settings-content');
      const footer=page.locator('.settings-footer');
      const c=await content.boundingBox();const f=await footer.boundingBox();
      expect(c&&f&&c.y+c.height<=f.y+1).toBe(true);
      await expect(page.getByRole('button',{name:'Save settings'})).toBeInViewport({ratio:.9});
      await page.screenshot({path:info.outputPath('settings.png'),animations:'disabled'});
      for(const tab of ['Setup','Config','Voice & hotkeys','Tools','Knowledge','Performance','Diagnostics']){
        const button=nav.getByRole('button',{name:tab,exact:true});
        await button.click();
        await expect(button).toHaveAttribute('aria-current','page');
        await expect(page.getByRole('heading',{name:tab,exact:true})).toBeVisible();
        await noHorizontalOverflow(page);
      }
      await nav.getByRole('button',{name:'Config',exact:true}).click();
      await page.getByLabel('Chat model').fill('qwen3:1.7b');
      await page.getByRole('button',{name:'Save settings'}).click();
      const status=page.getByRole('status');
      await expect(status).toContainText('Settings saved');
      await expect(status).toBeInViewport({ratio:.9});
      await noHorizontalOverflow(page);
      expect(await page.evaluate(()=>document.documentElement.scrollHeight<=innerHeight+1)).toBe(true);
    });
  });
}
test.describe('compact keyboard and contrast',()=>{
  test.use({deviceScaleFactor:1.5,viewport:{width:360,height:400}});
  test('permission details scroll without clipping decision buttons; Escape denies',async({page})=>{
    await page.goto('/?demoTool=long-url');
    await page.getByRole('textbox',{name:'Type a message'}).fill('Preview action');
    await page.getByRole('button',{name:'Send message'}).click();
    const dialog=page.getByRole('dialog',{name:'Approve local action'});
    const deny=dialog.getByRole('button',{name:'Deny',exact:true});
    await expect(deny).toBeFocused();
    await expect(deny).toBeInViewport({ratio:.9});
    await expect(dialog.getByRole('button',{name:'Allow once'})).toBeInViewport({ratio:.9});
    const detail=dialog.locator('.approval-body');
    expect(await detail.evaluate(el=>el.scrollHeight>el.clientHeight)).toBe(true);
    await detail.focus();
    await page.keyboard.press('End');
    await expect.poll(()=>detail.evaluate(el=>el.scrollTop)).toBeGreaterThan(0);
    await deny.focus();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText('Open website: Not completed')).toBeVisible();
    await expect(page.getByRole('textbox',{name:'Type a message'})).toBeFocused();
    await noHorizontalOverflow(page);
  });
  test('keyboard skip link and reduced motion/high contrast',async({page})=>{
    await page.emulateMedia({forcedColors:'active',reducedMotion:'reduce'});
    await page.goto('/?settings=1');
    await page.keyboard.press('Tab');
    const skip=page.getByRole('link',{name:'Skip to settings content'});
    await expect(skip).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#settings-content')).toBeFocused();
    await expect(page.getByRole('heading',{name:'Config',exact:true})).toBeVisible();
    await noHorizontalOverflow(page);
    await page.goto('/');
    const orb=page.getByRole('button',{name:'Hold to talk'});
    await orb.focus();
    expect(await orb.evaluate(el=>getComputedStyle(el).animationName)).toBe('none');
    expect(await orb.evaluate(el=>getComputedStyle(el).outlineStyle)).toBe('solid');
    await page.keyboard.down('Space');
    await expect(page.getByText('Listening…',{exact:true})).toBeVisible();
    await page.keyboard.up('Space');
    await expect(page.getByText('Demo voice input')).toBeVisible();
  });
});
