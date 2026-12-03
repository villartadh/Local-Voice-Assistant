import {test,expect} from '@playwright/test';
import {defaultConfig} from '../../src/contracts';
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
test('runtime diagnostic preview explicitly distinguishes simulated counters',async({page})=>{
 await page.goto('/?settings=1');
 await page.getByRole('button',{name:'Diagnostics',exact:true}).click();
 await page.getByRole('button',{name:'Refresh runtime counts'}).click();
 await expect(page.getByText('Simulated preview — no native runtime connected.',{exact:false})).toBeVisible();
 await expect(page.getByText('Audio chunks produced',{exact:true})).toBeVisible();
});

test('optional local speech provider can be selected and restored',async({page})=>{
 await page.goto('/?settings=1&setup=1');
 await expect(page.getByLabel('Speech provider')).toHaveValue('chatterbox');
 await page.getByLabel('Speech provider').selectOption('kokoro');
 await page.getByLabel('Speech server URL').fill('http://127.0.0.1:8880');
 await page.getByRole('textbox',{name:/^Voice\b/}).fill('af_heart');
 await page.getByRole('button',{name:'Save and check services'}).click();
 await expect(page.getByText('Kokoro health endpoint',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Config',exact:true}).click();
 await expect(page.getByLabel('Speech provider')).toHaveValue('kokoro');
 await expect(page.getByRole('textbox',{name:/^Voice\b/})).toHaveValue('af_heart');
 await page.getByLabel('Speech provider').selectOption('chatterbox');
 await page.getByRole('button',{name:'Save settings'}).click();
 await expect(page.getByRole('status')).toContainText('Settings saved');
});

test('optional inference provider is explicit and text-only',async({page})=>{
 await page.goto('/?settings=1');
 await expect(page.getByLabel('Inference provider')).toHaveValue('ollama');
 await page.getByLabel('Inference provider').selectOption('openai-local');
 await page.getByLabel('Local inference URL').fill('http://127.0.0.1:8080');
 await page.getByLabel('Local inference model').fill('local-test');
 await expect(page.getByText('No automatic fallback.',{exact:false})).toBeVisible();
 await page.getByRole('button',{name:'Save settings'}).click();
 await expect(page.getByRole('status')).toContainText('Settings saved');
 await page.getByRole('button',{name:'Setup',exact:true}).click();
 await expect(page.getByText('Optional text-only inference is selected in Config.',{exact:false})).toBeVisible();
 await page.getByRole('button',{name:'Config',exact:true}).click();
 await expect(page.getByLabel('Local inference model')).toHaveValue('local-test');
 await page.getByLabel('Inference provider').selectOption('ollama');
 await expect(page.getByLabel('Local inference model')).toHaveCount(0);
});

test('optional inference readiness uses its own simulated catalog',async({page})=>{
 await page.goto('/?settings=1&demoModels=1');
 await page.getByLabel('Inference provider').selectOption('openai-local');
 await page.getByLabel('Local inference model').fill('local-test');
 await page.getByRole('button',{name:'Save settings'}).click();
 await expect(page.getByRole('status')).toContainText('Settings saved');
 await page.getByRole('button',{name:'Setup',exact:true}).click();
 await page.getByRole('button',{name:'Save and check services'}).click();
 await expect(page.getByText('Local inference catalog',{exact:true})).toBeVisible();
 await expect(page.getByText('Local text chat appears ready.',{exact:false})).toBeVisible();
});

test('Windows UTF-16 knowledge import previews text before indexing',async({page})=>{
 await page.goto('/?settings=1');
 await page.getByRole('button',{name:'Knowledge',exact:true}).click();
 await page.locator('input[type=file]').setInputFiles({name:'shop-notes.txt',mimeType:'text/plain',buffer:Buffer.concat([Buffer.from([0xff,0xfe]),Buffer.from('Kumusta! ₱25','utf16le')])});
 await expect(page.getByLabel('Source name')).toHaveValue('shop-notes.txt');
 await expect(page.getByPlaceholder('Paste your notes here…')).toHaveValue('Kumusta! ₱25');
 await expect(page.getByText('No sources yet.')).toBeVisible();
 await page.getByRole('button',{name:'Add to knowledge'}).click();
 await expect(page.getByText('shop-notes.txt',{exact:true})).toBeVisible();
});

test('DOCX import extracts editable paragraphs without indexing automatically',async({page})=>{
 const {zipSync,strToU8}=await import('fflate');
 const archive=zipSync({'word/document.xml':strToU8('<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Shop prices</w:t></w:r></w:p><w:p><w:r><w:t>₱25 &amp; up</w:t></w:r></w:p></w:body></w:document>')});
 await page.goto('/?settings=1');
 await page.getByRole('button',{name:'Knowledge',exact:true}).click();
 await page.locator('input[type=file]').setInputFiles({name:'prices.docx',mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',buffer:Buffer.from(archive)});
 await expect(page.getByLabel('Source name')).toHaveValue('prices.docx');
 await expect(page.getByPlaceholder('Paste your notes here…')).toHaveValue('Shop prices\n₱25 & up');
 await expect(page.getByText('No sources yet.')).toBeVisible();
 await page.getByRole('button',{name:'Add to knowledge'}).click();
 await expect(page.getByText('prices.docx',{exact:true})).toBeVisible();
});

test('PDF import previews embedded text and rejects an invalid PDF',async({page})=>{
 const stream='BT /F1 12 Tf 72 720 Td (Shop price 25 pesos) Tj ET';
 const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>','<< /Length '+stream.length+' >>\nstream\n'+stream+'\nendstream'];
 let pdf='%PDF-1.4\n';const offsets=[0];
 for(let i=0;i<objects.length;i++){offsets.push(pdf.length);pdf+=(i+1)+' 0 obj\n'+objects[i]+'\nendobj\n';}
 const xref=pdf.length;pdf+='xref\n0 6\n0000000000 65535 f \n'+offsets.slice(1).map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n';
 await page.goto('/?settings=1');
 await page.getByRole('button',{name:'Knowledge',exact:true}).click();
 await page.locator('input[type=file]').setInputFiles({name:'prices.pdf',mimeType:'application/pdf',buffer:Buffer.from(pdf)});
 await expect(page.getByLabel('Source name')).toHaveValue('prices.pdf',{timeout:20000});
 await expect(page.getByPlaceholder('Paste your notes here…')).toHaveValue('Shop price 25 pesos');
 await expect(page.getByText('No sources yet.')).toBeVisible();
 await page.locator('input[type=file]').setInputFiles({name:'broken.pdf',mimeType:'application/pdf',buffer:Buffer.from('broken')});
 await expect(page.getByText('Invalid PDF header',{exact:false})).toBeVisible();
 await expect(page.getByLabel('Source name')).toHaveValue('prices.pdf');
 await expect(page.getByPlaceholder('Paste your notes here…')).toHaveValue('Shop price 25 pesos');
});

test('models catalog and preview failure are explicit; navigation resets scroll',async({page})=>{
 await page.goto('/?settings=1&setup=1&demoModels=1');
 await page.getByRole('button',{name:'Download models',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Models',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Download',exact:true})).toHaveCount(9);
 await page.getByRole('button',{name:'Refresh installed models'}).click();
 await expect(page.getByText('Installed tag detected')).toHaveCount(3);
 page.once('dialog',d=>d.accept());
 await page.getByRole('button',{name:'Download',exact:true}).first().click();
 await expect(page.getByRole('status')).toContainText('unavailable in UI preview');
 await page.getByRole('button',{name:'Diagnostics',exact:true}).click();
 await page.getByRole('button',{name:'Check services'}).click();
 const notice=page.getByRole('status');
 await expect(notice).toContainText('Checked saved settings');
 expect(await notice.evaluate(e=>e.scrollHeight<=e.clientHeight+1)).toBe(true);
 await page.getByRole('button',{name:'Models',exact:true}).click();
 expect(await page.locator('.settings-content').evaluate(e=>e.scrollTop)).toBe(0);
});

for(const [width,height] of [[800,720],[620,500],[1000,850]]) test('models layout evidence '+width+'x'+height,async({page},testInfo)=>{
 await page.setViewportSize({width,height});await page.goto('/?settings=1&demoModels=1');
 await page.getByRole('button',{name:'Models',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Models',exact:true})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:testInfo.outputPath('models.png')});
 await page.getByRole('heading',{name:/Chatterbox Nano/}).scrollIntoViewIfNeeded();
 await page.screenshot({path:testInfo.outputPath('voice-models.png')});
 await page.getByRole('button',{name:'Diagnostics',exact:true}).click();
 await page.getByRole('button',{name:'Check services'}).click();
 await expect(page.getByRole('status')).toContainText('Checked saved settings');
 await page.screenshot({path:testInfo.outputPath('diagnostics.png')});
});

test('installed model can be selected and saved directly from Models',async({page})=>{
 await page.goto('/?settings=1&demoModels=1');
 await page.getByRole('button',{name:'Models',exact:true}).click();
 await page.getByRole('button',{name:'Refresh installed models'}).click();
 await page.getByRole('button',{name:'Use Qwen3 1.7B',exact:true}).click();
 await expect(page.getByRole('status')).toContainText('Selected qwen3:1.7b');
 await page.getByRole('button',{name:'Save settings',exact:true}).click();
 await page.getByRole('button',{name:'Config',exact:true}).click();
 await expect(page.getByLabel('Chat model')).toHaveValue('qwen3:1.7b');
});

test('portable runtime controls clearly reject preview installation',async({page})=>{
 await page.goto('/?settings=1');
 await page.getByRole('button',{name:'Models',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Portable Ollama runtime (Windows)'})).toBeVisible();
 await expect(page.getByRole('button',{name:'Start',exact:true})).toBeDisabled();
 await page.getByRole('button',{name:'Check runtime'}).click();
 await expect(page.getByRole('status')).toContainText('unavailable in UI preview');
});

test('Chatterbox runtime controls distinguish installation from speech readiness',async({page})=>{
 await page.goto('/?settings=1');
 await page.getByRole('button',{name:'Models',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Chatterbox Original runtime (Windows)'})).toBeVisible();
 await expect(page.getByText('This installs the speech dependencies, not the model weights or a running service.',{exact:false})).toBeVisible();
 await expect(page.getByRole('button',{name:'Start speech',exact:true})).toBeDisabled();
 await expect(page.getByRole('button',{name:'Stop speech',exact:true})).toBeDisabled();
 await page.getByRole('button',{name:'Check speech runtime'}).click();
 await expect(page.getByRole('status')).toContainText('unavailable in UI preview');
});


test('partial speech setup offers explicit non-destructive retry',async({page})=>{
 await page.goto('/?settings=1&demoSpeechPartial=1');
 await page.getByRole('button',{name:'Models',exact:true}).click();
 await page.getByRole('button',{name:'Check speech runtime'}).click();
 const retry=page.getByRole('button',{name:'Retry Chatterbox installation'});
 await expect(retry).toBeEnabled();
 page.once('dialog',async d=>{expect(d.message()).toContain('retained');await d.dismiss();});
 await retry.click();
 await expect(retry).toBeEnabled();
 page.once('dialog',d=>d.accept());
 await retry.click();
 await expect(page.getByRole('status')).toContainText('unavailable in UI preview');
});


test('missing Python offers explicit private runtime provisioning',async({page})=>{
 await page.goto('/?settings=1&demoPythonMissing=1');
 await page.getByRole('button',{name:'Models',exact:true}).click();
 await page.getByRole('button',{name:'Check speech runtime'}).click();
 const install=page.getByRole('button',{name:'Install Python 3.11 runtime'});
 await expect(install).toBeEnabled();
 await expect(page.getByRole('button',{name:'Install Chatterbox Original runtime'})).toBeDisabled();
 page.once('dialog',async d=>{expect(d.message()).toContain('private');await d.dismiss();});
 await install.click();
 await expect(install).toBeEnabled();
 page.once('dialog',d=>d.accept());
 await install.click();
 await expect(page.getByRole('status')).toContainText('unavailable in UI preview');
});

test('native starter setup waits for consent and downloads only missing models',async({page})=>{
 await page.addInitScript(({config})=>{
  const calls:string[]=[];
  let whisper=false,qwen=false;
  const state=window as unknown as {__starterCalls:string[];__TAURI_INTERNALS__:unknown;__TAURI_EVENT_PLUGIN_INTERNALS__:unknown};
  state.__starterCalls=calls;
  state.__TAURI_EVENT_PLUGIN_INTERNALS__={unregisterListener:()=>{}};
  state.__TAURI_INTERNALS__={
   transformCallback:()=>1,
   invoke:async(name:string,args?:{id?:string;config?:{whisper_model?:string}})=>{
    calls.push(args?.id?name+':'+args.id:name);
    if(name==='get_config')return config;
    if(name==='get_setup_required')return true;
    if(name==='get_hotkey_status')return {talk_registered:false,dismiss_registered:false};
    if(name==='list_sources')return [];
    if(name==='scan_local_setup')return {health:{ollama_reachable:true,available_models:qwen?['qwen3:1.7b']:[],whisper_file_exists:whisper&&!!args?.config?.whisper_model},managed_whisper_path:whisper?'C:/fixture/ggml-base.bin':null};
    if(name==='download_model'&&args?.id==='qwen-small'){qwen=true;return {message:'done'};}
    if(name==='download_model'&&args?.id==='whisper'){whisper=true;return {path:'C:/fixture/ggml-base.bin'};}
    return 1;
   }
  };
 },{config:defaultConfig});
 await page.goto('/?settings=1');
 const button=page.getByRole('button',{name:'Set up recommended models'});
 await expect(button).toBeEnabled();
 page.once('dialog',dialog=>dialog.dismiss());
 await button.click();
 const calls=()=>page.evaluate(()=> (window as unknown as {__starterCalls:string[]}).__starterCalls);
 expect((await calls()).some(name=>name.startsWith('download_model'))).toBeFalsy();
 page.once('dialog',dialog=>dialog.accept());
 await button.click();
 await expect(page.getByRole('status')).toContainText('Review the selected models');
 expect((await calls()).filter(name=>name.startsWith('download_model'))).toEqual(['download_model:qwen-small','download_model:whisper']);
 expect(await calls()).not.toContain('set_config');
});
