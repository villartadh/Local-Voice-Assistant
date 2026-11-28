import {test,expect} from '@playwright/test';
test('assistant text, cancel, clear and settings',async({page})=>{
 await page.goto('/');
 await expect(page.getByText('Interface preview — no microphone or AI services connected.')).toBeVisible();
 await page.getByRole('textbox',{name:'Type a message'}).fill('Hello');
 await page.getByRole('button',{name:'Send message'}).click();
 await expect(page.getByText('Hello',{exact:true})).toBeVisible();
 await expect(page.getByText('This is a user interface preview.',{exact:false})).toBeVisible();
 await page.getByRole('button',{name:'Clear conversation'}).click();
 await expect(page.getByText('How can I help?')).toBeVisible();
 await page.getByRole('button',{name:'Settings'}).click();
 await expect(page.getByRole('heading',{name:'Config',exact:true})).toBeVisible();
});
test('hold and release microphone preview; cancel clears',async({page})=>{
 await page.goto('/');
 const button=page.getByRole('button',{name:'Hold to talk'});
 await button.focus();await page.keyboard.down('Space');
 await expect(page.getByText('Listening…',{exact:true})).toBeVisible();
 await page.keyboard.up('Space');await expect(page.getByText('Demo voice input')).toBeVisible();
 await page.getByRole('button',{name:'Clear conversation'}).click();await expect(page.getByText('Ready to listen')).toBeVisible();
});
test('settings, permission toggle, diagnostics and local preview sources',async({page})=>{
 await page.goto('/?settings=1');
 await page.getByLabel('Chat model').fill('qwen3:1.7b');
 await page.getByRole('button',{name:'Save settings'}).click();
 await expect(page.getByRole('status')).toContainText('Settings saved');
 await page.getByRole('button',{name:'Tools',exact:true}).click();
 const clipboard=page.getByLabel(/Read clipboard/);await expect(clipboard).not.toBeChecked();await clipboard.check();
 await page.getByRole('button',{name:'Save permissions'}).click();
 await expect(page.getByRole('status')).toContainText('Settings saved');
 await page.getByRole('button',{name:'Knowledge',exact:true}).click();
 await page.getByLabel('Source name').fill('Print list');await page.getByLabel('Text',{exact:true}).fill('Paper costs 5 pesos.');
 await page.getByRole('button',{name:'Add to knowledge'}).click();await expect(page.getByText('Print list')).toBeVisible();
 page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Delete',exact:true}).click();await expect(page.getByText('No sources yet.')).toBeVisible();
 await page.getByRole('button',{name:'Diagnostics',exact:true}).click();await page.getByRole('button',{name:'Check services'}).click();
 await expect(page.getByText('Loopback policy')).toBeVisible();await expect(page.getByText('Not confirmed').first()).toBeVisible();
});
for(const [width,height] of [[400,580],[320,400],[800,720]])test('orb viewport '+width+'x'+height,async({page})=>{
 await page.setViewportSize({width,height});await page.goto('/');
 const hasOverflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth||document.documentElement.scrollHeight>innerHeight);
 expect(hasOverflow).toBe(false);await expect(page.getByRole('button',{name:'Hold to talk'})).toBeVisible();await expect(page.getByRole('textbox',{name:'Type a message'})).toBeVisible();
});

test('first-run setup guides local configuration and reports missing services without downloads',async({page})=>{
 await page.goto('/?settings=1&setup=1');
 await expect(page.getByRole('heading',{name:'Setup',exact:true})).toBeVisible();
 await expect(page.getByText('Get your local assistant ready')).toBeVisible();
 await page.getByRole('button',{name:'Use lightweight Qwen3 model'}).click();
 await expect(page.getByLabel('Chat model')).toHaveValue('qwen3:1.7b');
 await page.getByLabel('Enable spoken responses').uncheck();
 await page.getByRole('button',{name:'Save and check services'}).click();
 await expect(page.getByRole('status')).toContainText('Settings saved and checked');
 await expect(page.getByText('Local text chat is not ready yet.',{exact:false})).toBeVisible();
 await expect(page.getByText('Disabled',{exact:true})).toHaveCount(2);
 await page.getByLabel('Whisper model path').fill('C:/models/ggml-base.bin');
 await expect(page.getByText('Local text chat is not ready yet.',{exact:false})).toHaveCount(0);
 await page.getByRole('button',{name:'Save without checking'}).click();
 await expect(page.getByRole('status')).toContainText('Settings saved');
 await page.getByRole('button',{name:'Config',exact:true}).click();
 await expect(page.getByLabel('Chat model')).toHaveValue('qwen3:1.7b');
 await expect(page.getByLabel('Enable spoken responses')).not.toBeChecked();
});

test('scan detects simulated models without saving; selection is explicit and cloud models omitted',async({page})=>{
 await page.goto('/?settings=1&setup=1&demoModels=1');
 await expect(page.getByRole('heading',{name:'Setup',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Scan local models'}).click();
 await expect(page.getByText('Simulated preview scan.',{exact:false})).toBeVisible();
 await expect(page.getByLabel('Whisper model path')).toHaveValue('');
 await expect(page.getByLabel('Chat model')).toHaveValue('qwen3:4b');
 await expect(page.locator('select option[value="example:cloud"]')).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Open Windows model setup'})).toHaveCount(0);
 await page.getByRole('button',{name:'Use detected Whisper file'}).click();
 await expect(page.getByLabel('Whisper model path')).toHaveValue(/ggml-base.bin$/);
 await page.getByLabel('Choose an installed model').selectOption('qwen3:1.7b');
 await expect(page.getByLabel('Chat model')).toHaveValue('qwen3:1.7b');
 await page.getByRole('button',{name:'Save and check services'}).click();
 await expect(page.getByText('Local text chat appears ready.',{exact:false})).toBeVisible();
 await expect(page.getByText('Whisper file found.',{exact:false})).toBeVisible();
 await page.getByRole('button',{name:'Config',exact:true}).click();
 await expect(page.getByLabel('Chat model')).toHaveValue('qwen3:1.7b');
});

test('scan uses draft settings without persisting them',async({page})=>{
 await page.goto('/?settings=1&setup=1&demoModels=1');
 await expect(page.getByRole('heading',{name:'Setup',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Scan local models'}).click();
 await page.getByRole('button',{name:'Use detected Whisper file'}).click();
 await page.getByRole('button',{name:'Scan local models'}).click();
 await expect(page.getByText('Whisper file found.',{exact:false})).toBeVisible();
 await page.getByRole('button',{name:'Diagnostics',exact:true}).click();
 await page.getByRole('button',{name:'Check services'}).click();
 await expect(page.locator('.diagnostic-list .toggle-row').filter({hasText:'Whisper model file'})).toContainText('Not confirmed');
});


test('voice settings list devices, reject ambiguous selection and keep active shortcut until restart',async({page})=>{
 await page.goto('/?settings=1');
 await page.getByRole('button',{name:'Voice & hotkeys'}).click();
 await page.getByRole('button',{name:'Refresh microphones'}).click();
 await expect(page.getByText('Simulated microphone list; no device was accessed.')).toBeVisible();
 await expect(page.locator('option[value="Duplicate name"]')).toBeDisabled();
 await page.getByLabel('Input device').selectOption('Demo USB microphone');
 await expect(page.getByText('Selected microphone found')).toBeVisible();
 await page.getByLabel('Shortcut profile').selectOption('ctrl-alt-f9-f10');
 await expect(page.getByText('Shortcut changes are not yet saved.')).toBeVisible();
 await page.getByRole('button',{name:'Save voice settings'}).click();
 await expect(page.getByText('Restart required for saved shortcut profile.')).toBeVisible();
 await expect(page.getByText('Active push-to-talk:',{exact:false})).toContainText('Ctrl+Alt+Z');
 await page.getByRole('button',{name:'Config',exact:true}).click();
 await page.getByRole('button',{name:'Voice & hotkeys'}).click();
 await expect(page.getByLabel('Input device')).toHaveValue('Demo USB microphone');
});
test('keyboard focus loss discards recording and subsequent hold can recover',async({page})=>{
 await page.goto('/');
 const button=page.getByRole('button',{name:'Hold to talk'});
 await button.focus();await page.keyboard.down('Space');
 await expect(page.getByText('Listening…',{exact:true})).toBeVisible();
 await page.getByRole('textbox',{name:'Type a message'}).focus();
 await expect(page.getByText('Ready to listen')).toBeVisible();
 await page.keyboard.up('Space');
 await expect(page.getByText('Demo voice input')).toHaveCount(0);
 await button.focus();await page.keyboard.down('Space');await page.keyboard.up('Space');
 await expect(page.getByText('Demo voice input')).toBeVisible();
});
test('recording safety timeout discards audio and late release does not submit',async({page})=>{
 await page.goto('/?demoTimeout=1');
 const button=page.getByRole('button',{name:'Hold to talk'});
 await button.focus();await page.keyboard.down('Space');
 await expect(page.getByText('Recording reached the 60-second limit',{exact:false})).toBeVisible();
 await page.keyboard.up('Space');
 await expect(page.getByText('Demo voice input')).toHaveCount(0);
 await expect(page.getByText('Needs attention')).toBeVisible();
 await page.keyboard.down('Space');await page.keyboard.up('Space');
 await expect(page.getByText('Demo voice input')).toBeVisible();
});


async function requestDemoAction(page:import('@playwright/test').Page){
 await page.getByRole('textbox',{name:'Type a message'}).fill('Test desktop action');
 await page.getByRole('button',{name:'Send message'}).click();
 await expect(page.getByRole('dialog',{name:'Approve local action'})).toBeVisible();
}
test('desktop approval denies and allows only the displayed action in preview',async({page})=>{
 await page.goto('/?demoTool=clipboard');
 await requestDemoAction(page);
 await page.getByRole('button',{name:'Deny',exact:true}).click();
 await expect(page.getByText('Read clipboard: Not completed')).toBeVisible();
 await expect(page.getByText('Simulated action declined.',{exact:false})).toBeVisible();
 await requestDemoAction(page);
 await page.getByRole('button',{name:'Allow once'}).click();
 await expect(page.getByText('Read clipboard: Completed')).toBeVisible();
 await expect(page.getByText('Simulated action approved.',{exact:false})).toBeVisible();
 await expect(page.getByRole('dialog',{name:'Approve local action'})).toHaveCount(0);
});
test('exact URL approval can be cancelled with no completed action',async({page})=>{
 await page.goto('/?demoTool=url');
 await requestDemoAction(page);
 await expect(page.getByText('Exact destination: https://example.org/',{exact:false})).toBeVisible();
 await page.getByRole('button',{name:'Stop',exact:true}).click();
 await expect(page.getByRole('dialog',{name:'Approve local action'})).toHaveCount(0);
 await expect(page.getByText('Open website: Completed')).toHaveCount(0);
});
test('expired approval closes without a completed action',async({page})=>{
 await page.goto('/?demoTool=expired');
 await requestDemoAction(page);
 await expect(page.getByText('Simulated approval expired.',{exact:false})).toBeVisible();
 await expect(page.getByText('Read clipboard: Not completed')).toBeVisible();
 await expect(page.getByRole('dialog',{name:'Approve local action'})).toHaveCount(0);
});

test('knowledge search, model change, re-index and replace use explicit source actions',async({page})=>{
 await page.goto('/?settings=1');
 await page.getByRole('button',{name:'Knowledge',exact:true}).click();
 await page.getByLabel('Source name').fill('Shop notes');
 await page.getByLabel('Text',{exact:true}).fill('Paper costs five pesos.');
 await page.getByRole('button',{name:'Add to knowledge'}).click();
 await expect(page.getByText('Shop notes',{exact:true})).toBeVisible();
 await page.getByLabel('Search query').fill('Paper');
 await page.getByRole('button',{name:'Search knowledge'}).click();
 await expect(page.getByText('Shop notes · chunk 1')).toBeVisible();
 await expect(page.getByText('Paper costs five pesos.',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Config',exact:true}).click();
 await page.getByLabel('Embedding model').fill('new-embedding-model');
 await page.getByRole('button',{name:'Save settings'}).click();
 await page.getByRole('button',{name:'Knowledge',exact:true}).click();
 await expect(page.getByText('Different model — re-index required')).toBeVisible();
 await page.getByRole('button',{name:'Search knowledge'}).click();
 await expect(page.getByText('No matching indexed sources.')).toBeVisible();
 await expect(page.getByText('1 skipped sources',{exact:false})).toBeVisible();
 page.once('dialog',d=>d.accept());
 await page.getByRole('button',{name:'Re-index',exact:true}).click();
 await expect(page.getByText('Indexed · fingerprint checked during search')).toBeVisible();
 await page.getByRole('button',{name:'Search knowledge'}).click();
 await expect(page.getByText('Paper costs five pesos.',{exact:true})).toBeVisible();
 await page.getByLabel('Source name').fill('Shop notes');
 await page.getByLabel('Text',{exact:true}).fill('Paper costs six pesos.');
 page.once('dialog',d=>d.dismiss());
 await page.getByRole('button',{name:'Add to knowledge'}).click();
 await expect(page.getByText('Paper costs five pesos.',{exact:true})).toBeVisible();
 page.once('dialog',d=>d.accept());
 await page.getByRole('button',{name:'Add to knowledge'}).click();
 await expect(page.getByRole('status')).toContainText('Stored 1 chunks.');
 await page.getByRole('button',{name:'Search knowledge'}).click();
 await expect(page.getByText('Paper costs six pesos.',{exact:true})).toBeVisible();
 await expect(page.getByText('Paper costs five pesos.',{exact:true})).toHaveCount(0);
});
test('orb shows retrieved references only for the current simulated turn',async({page})=>{
 await page.goto('/?demoTool=knowledge');
 await page.getByRole('textbox',{name:'Type a message'}).fill('What do my notes say?');
 await page.getByRole('button',{name:'Send message'}).click();
 await expect(page.getByText('Retrieved sources',{exact:true})).toBeVisible();
 await expect(page.getByText('Demo shop notes · chunk 1 · 92% similarity')).toBeVisible();
 await page.getByRole('button',{name:'Clear conversation'}).click();
 await expect(page.getByText('Retrieved sources',{exact:true})).toHaveCount(0);
});

test('diagnostics preview validates backup, preserves privacy and clears the local journal',async({page})=>{
 await page.goto('/?settings=1&demoRecovery=1');
 await page.getByRole('button',{name:'Diagnostics',exact:true}).click();
 await expect(page.getByText('Settings invalid or unreadable',{exact:true})).toBeVisible();
 await expect(page.getByText('A valid settings backup is available.',{exact:false})).toBeVisible();
 const restore=page.getByRole('button',{name:'Restore settings backup'});
 await expect(restore).toBeEnabled();
 page.once('dialog',d=>d.dismiss());
 await restore.click();
 await expect(page.getByText('Settings invalid or unreadable',{exact:true})).toBeVisible();
 page.once('dialog',d=>d.accept());
 await restore.click();
 await expect(page.getByText('Settings backup restored',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Config',exact:true}).click();
 await expect(page.getByLabel('Chat model')).toHaveValue('qwen3:1.7b');
 await page.getByRole('button',{name:'Diagnostics',exact:true}).click();
 await page.getByRole('button',{name:'Check services',exact:true}).click();
 await expect(page.getByText('Saved services checked',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Export support ZIP'}).click();
 await expect(page.getByText('Simulated export. No support ZIP was created.')).toBeVisible();
 page.once('dialog',d=>d.accept());
 await page.getByRole('button',{name:'Clear journal'}).click();
 await expect(page.getByText('Journal cleared',{exact:true})).toBeVisible();
 await expect(page.getByText('Saved services checked',{exact:true})).toHaveCount(0);
 await expect(page.getByText('No live check is recorded.',{exact:false})).toBeVisible();
});

test('performance profile saves and simulated missing playback stays unmeasured',async({page})=>{
 await page.goto('/?settings=1&demoPerformance=1');
 await page.getByRole('button',{name:'Performance',exact:true}).click();
 await expect(page.getByRole('radio',{name:/Balanced/})).toBeChecked();
 await page.getByRole('radio',{name:/Low memory/}).check();
 await page.getByRole('button',{name:'Save performance profile'}).click();
 await expect(page.getByRole('status')).toContainText('Settings saved.');
 await expect(page.getByText('UI preview only — measurements, if displayed, are simulated.',{exact:false})).toBeVisible();
 await expect(page.locator('.latency-row').filter({hasText:'First audio ready'})).toContainText('1.10 s');
 await expect(page.locator('.latency-row').filter({hasText:'First playback started'})).toContainText('Not measured');
 await page.getByRole('button',{name:'Config',exact:true}).click();
 await page.getByRole('button',{name:'Performance',exact:true}).click();
 await expect(page.getByRole('radio',{name:/Low memory/})).toBeChecked();
});
