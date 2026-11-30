import test from 'node:test';
import assert from 'node:assert/strict';
import {decodeKnowledgeText,MAX_KNOWLEDGE_BYTES} from '../src/knowledge-import.ts';
test('decodes UTF-8, UTF-8 BOM and Windows UTF-16 BOM without losing Filipino text',()=>{
 const text='Kumusta! ₱25\r\n';
 assert.equal(decodeKnowledgeText(new TextEncoder().encode(text)),text);
 assert.equal(decodeKnowledgeText(Uint8Array.from([0xef,0xbb,0xbf,...new TextEncoder().encode(text)])),text);
 const le=Buffer.from(text,'utf16le');
 assert.equal(decodeKnowledgeText(Uint8Array.from([0xff,0xfe,...le])),text);
 assert.equal(decodeKnowledgeText(Uint8Array.from([0xfe,0xff,...Buffer.from(le).swap16()])),text);
});
test('rejects invalid, empty, oversized and binary content',()=>{
 for(const bytes of [[0xff],[0xff,0xfe,0x41],[0x41,0],[0x41,1],[],[32,10]])assert.throws(()=>decodeKnowledgeText(Uint8Array.from(bytes)));
 assert.throws(()=>decodeKnowledgeText(new Uint8Array(MAX_KNOWLEDGE_BYTES+1)),/exceeds/);
 const expanded=Buffer.alloc(800_002);expanded[0]=0xff;expanded[1]=0xfe;
 for(let i=2;i<expanded.length;i+=2){expanded[i]=0x00;expanded[i+1]=0x4e;}
 assert.throws(()=>decodeKnowledgeText(expanded),/Decoded text exceeds/);
});
