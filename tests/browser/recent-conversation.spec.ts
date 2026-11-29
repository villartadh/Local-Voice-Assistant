import {test,expect,type Page} from '@playwright/test';

const openRecent=(page:Page)=>page.getByRole('button',{name:'Recent replies',exact:true});
const recentRegion=(page:Page)=>page.locator('.recent-conversation');
async function submit(page:Page,question:string){
 await page.getByRole('textbox',{name:'Type a message'}).fill(question);
 await page.getByRole('button',{name:'Send message'}).click();
}
async function complete(page:Page,question:string){
 await submit(page,question);
 await expect(page.getByText(question,{exact:true})).toBeVisible();
 await expect(page.getByText('This is a user interface preview.',{exact:false})).toBeVisible();
 await expect(openRecent(page)).toBeEnabled();
}
test('recent replies are explicit, ordered and hidden after dismiss',async({page},testInfo)=>{
 await page.setViewportSize({width:400,height:580});
 await page.goto('/');
 await openRecent(page).click();
 await expect(page.getByText('No completed exchanges yet.')).toBeVisible();
 await page.getByRole('button',{name:'Current reply',exact:true}).click();
 await complete(page,'Synthetic first question');
 await complete(page,'Synthetic second question');
 await expect(page.getByText('Synthetic first question',{exact:true})).toHaveCount(0);
 await openRecent(page).click();
 await expect(recentRegion(page).locator('.user-message p')).toHaveText(['Synthetic first question','Synthetic second question']);
 await expect(recentRegion(page).locator('.assistant-message')).toHaveCount(2);
 await expect(page.getByRole('button',{name:'Current reply',exact:true})).toHaveAttribute('aria-pressed','true');
 await expect(page.getByText(/Text stays in memory until cleared or quit/)).toBeVisible();
 const scrollRegion=page.getByRole('region',{name:'Recent replies scroll area'});
 expect(await scrollRegion.evaluate(el=>el.clientHeight)).toBeGreaterThan(245);
 await expect(page.getByRole('button',{name:'Hold to talk'})).toBeVisible();
 await page.screenshot({path:testInfo.outputPath('recent-conversation.png'),animations:'disabled'});
 await page.getByRole('button',{name:'Dismiss',exact:true}).click();
 await expect(page.getByText('How can I help?')).toBeVisible();
 await expect(recentRegion(page)).toHaveCount(0);
 await openRecent(page).click();
 await expect(recentRegion(page).locator('.recent-exchange')).toHaveCount(2);
});
test('recent replies retain six completed pairs and clear without browser storage',async({page})=>{
 await page.goto('/');
 for(let i=0;i<7;i++)await complete(page,'Synthetic numbered question '+i);
 await openRecent(page).click();
 await expect(recentRegion(page).locator('.user-message p')).toHaveText([1,2,3,4,5,6].map(i=>'Synthetic numbered question '+i));
 const scrollArea=page.getByRole('region',{name:'Recent replies scroll area'});
 await scrollArea.focus();
 await scrollArea.press('End');
 await expect.poll(()=>scrollArea.evaluate(el=>el.scrollTop)).toBeGreaterThan(0);
 await page.getByRole('button',{name:'Clear conversation'}).click();
 await expect(page.getByText('How can I help?')).toBeVisible();
 await openRecent(page).click();
 await expect(page.getByText('No completed exchanges yet.')).toBeVisible();
 expect(await page.evaluate(()=>[localStorage.length,sessionStorage.length])).toEqual([0,0]);
});
test('cancelled approval is not a completed exchange, including on compact viewport',async({page})=>{
 await page.setViewportSize({width:320,height:400});
 await page.goto('/?demoTool=clipboard');
 await submit(page,'Completed synthetic approval');
 await expect(page.getByRole('dialog',{name:'Approve local action'})).toBeVisible();
 await expect(openRecent(page)).toBeDisabled();
 await page.getByRole('button',{name:'Deny',exact:true}).click();
 await expect(openRecent(page)).toBeEnabled();
 await openRecent(page).click();
 await expect(recentRegion(page).locator('.recent-exchange')).toHaveCount(1);
 const scrollArea=page.locator('#conversation-messages');
 await scrollArea.focus();
 await expect(scrollArea).toBeFocused();
 await submit(page,'Cancelled synthetic approval');
 await expect(page.getByRole('dialog',{name:'Approve local action'})).toBeVisible();
 await expect(recentRegion(page)).toHaveCount(0);
 await page.getByRole('button',{name:'Stop',exact:true}).click();
 await openRecent(page).click();
 await expect(recentRegion(page).locator('.user-message p')).toHaveText(['Completed synthetic approval']);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth||document.documentElement.scrollHeight>innerHeight)).toBe(false);
});
