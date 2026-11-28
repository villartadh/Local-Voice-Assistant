import {test,expect} from '@playwright/test';
import {docx,sampleXml,sampleText,wordXml} from '../fixtures/docx-fixtures.mjs';
const mimeType='application/vnd.openxmlformats-officedocument.wordprocessingml.document';
async function openKnowledge(page:import('@playwright/test').Page){
 await page.goto('/?settings=1');
 await page.getByRole('button',{name:'Knowledge',exact:true}).click();
}
async function chooseWord(page:import('@playwright/test').Page,buffer:Buffer,name='Synthetic notes.docx'){
 await page.locator('input[type=file]').setInputFiles({name,mimeType,buffer});
}
test('Word body, Unicode, table cells and line breaks preview locally before explicit indexing',async({page},info)=>{
 const outbound:string[]=[];
 page.on('request',r=>{if(!r.url().startsWith('http://127.0.0.1:1420/'))outbound.push(r.url());});
 await openKnowledge(page);
 await chooseWord(page,docx());
 await expect(page.getByRole('status')).toContainText('Word body text extracted locally');
 await expect(page.getByLabel('Source name')).toHaveValue('Synthetic notes.docx');
 await expect(page.getByLabel('Text',{exact:true})).toHaveValue(sampleText);
 await expect(page.locator('.source')).toHaveCount(0);
 await expect(page.getByText('No sources yet.')).toBeVisible();
 await page.screenshot({path:info.outputPath('docx-import.png'),animations:'disabled'});
 await page.getByRole('button',{name:'Add to knowledge'}).click();
 await expect(page.locator('.source')).toHaveCount(1);
 await expect(page.locator('.source')).toContainText('Synthetic notes.docx');
 await page.getByLabel('Search query').fill('Kumusta');
 await page.getByRole('button',{name:'Search knowledge'}).click();
 await expect(page.locator('.knowledge-hit')).toContainText('Kumusta');
 expect(outbound).toEqual([]);
});
test('cancelled replacement and malformed DOCX preserve the unsaved draft and existing knowledge',async({page})=>{
 await openKnowledge(page);
 await page.getByLabel('Source name').fill('Existing source');
 await page.getByLabel('Text',{exact:true}).fill('Existing indexed text');
 await page.getByRole('button',{name:'Add to knowledge'}).click();
 await expect(page.locator('.source')).toContainText('Existing source');
 await page.getByLabel('Source name').fill('Unsaved draft');
 await page.getByLabel('Text',{exact:true}).fill('Keep this draft');
 page.once('dialog',d=>d.dismiss());
 await chooseWord(page,docx());
 await expect(page.getByLabel('Text',{exact:true})).toHaveValue('Keep this draft');
 page.once('dialog',d=>d.accept());
 await chooseWord(page,docx('<notWord/>'),'Invalid.docx');
 await expect(page.getByRole('status')).toContainText('Invalid Word document XML');
 await expect(page.getByLabel('Source name')).toHaveValue('Unsaved draft');
 await expect(page.getByLabel('Text',{exact:true})).toHaveValue('Keep this draft');
 await expect(page.locator('.source')).toHaveCount(1);
 await expect(page.locator('.source')).toContainText('Existing source');
 page.once('dialog',d=>d.accept());
 await chooseWord(page,docx(sampleXml,{flags:0x808}),'Streaming.docx');
 await expect(page.getByLabel('Text',{exact:true})).toHaveValue(sampleText);
 await expect(page.getByLabel('Source name')).toHaveValue('Streaming.docx');
 await expect(page.locator('.source')).toHaveCount(1);
});
test('DOCX refuses DTD and processing instructions without network or draft side effects',async({page})=>{
 const outbound:string[]=[];
 page.on('request',r=>{if(!r.url().startsWith('http://127.0.0.1:1420/'))outbound.push(r.url());});
 await openKnowledge(page);
 const evil='<!DOCTYPE w:document SYSTEM "https://example.invalid/never-fetch">'+sampleXml.replace(/^<\?xml[^?]+\?>/,'');
 await chooseWord(page,docx(evil));
 await expect(page.getByRole('status')).toContainText('Unsupported XML declarations');
 await expect(page.getByLabel('Text',{exact:true})).toHaveValue('');
 await chooseWord(page,docx(sampleXml.replace('</w:body>','<?xml-stylesheet href="https://example.invalid/never-fetch"?></w:body>')));
 await expect(page.getByRole('status')).toContainText('Unsupported XML processing instruction');
 expect(outbound).toEqual([]);
 await expect(page.locator('.source')).toHaveCount(0);
});
test('empty, over-budget and excessively nested Word contents fail without replacing a draft',async({page})=>{
 await openKnowledge(page);
 await chooseWord(page,docx(wordXml('<w:p/>')));
 await expect(page.getByRole('status')).toContainText('No readable text');
 await chooseWord(page,docx(wordXml('<w:p><w:r><w:t>'+'€'.repeat(333334)+'</w:t></w:r></w:p>')));
 await expect(page.getByRole('status')).toContainText('exceeds the 1 MB knowledge limit');
 await chooseWord(page,docx(wordXml('<w:sdt>'.repeat(140)+'<w:p><w:r><w:t>Deep</w:t></w:r></w:p>'+'</w:sdt>'.repeat(140))));
 await expect(page.getByRole('status')).toContainText('structure exceeds the safe extraction limit');
 await expect(page.getByLabel('Text',{exact:true})).toHaveValue('');
 await expect(page.locator('.source')).toHaveCount(0);
});
test('strict OOXML and escaped markup remain plain text; external parts never rendered',async({page})=>{
 await openKnowledge(page);
 const xml=wordXml('<w:p><w:r><w:t>&lt;img src="https://example.invalid/no"&gt;</w:t></w:r></w:p>').replace(
   'http://schemas.openxmlformats.org/wordprocessingml/2006/main','http://purl.oclc.org/ooxml/wordprocessingml/main');
 await chooseWord(page,docx(xml,{method:0}));
 await expect(page.getByLabel('Text',{exact:true})).toHaveValue('<img src="https://example.invalid/no">');
 await expect(page.locator('img[src^="https://example.invalid"]')).toHaveCount(0);
 await expect(page.locator('.source')).toHaveCount(0);
});
test('plain UTF-8 file remains supported and PDF is explicitly rejected',async({page})=>{
 await openKnowledge(page);
 await page.locator('input[type=file]').setInputFiles({name:'Notes.txt',mimeType:'text/plain',buffer:Buffer.from('₱5\nMaayong buntag')});
 await expect(page.getByLabel('Text',{exact:true})).toHaveValue('₱5\nMaayong buntag');
 page.once('dialog',d=>d.accept());
 await page.locator('input[type=file]').setInputFiles({name:'Notes.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4')});
 await expect(page.getByRole('status')).toContainText('PDF and legacy DOC are not supported');
 await expect(page.getByLabel('Text',{exact:true})).toHaveValue('₱5\nMaayong buntag');
});
