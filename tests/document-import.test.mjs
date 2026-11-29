import test from 'node:test';
import assert from 'node:assert/strict';
import {crc32,extractDocumentXml,readKnowledgeFile,validateKnowledgeText,MAX_DOCX_BYTES,MAX_KNOWLEDGE_BYTES} from '../src/documentImport.ts';
import {docx,zip,sampleXml,wordXml} from './fixtures/docx-fixtures.mjs';

const file=(name,bytes)=>new File([bytes],name);
test('archive reader verifies CRC and extracts only the exact main XML with stored, deflate and descriptor compression',async()=>{
 assert.equal(crc32(Buffer.from('123456789')),0xcbf43926);
 for(const options of [{method:0},{method:8},{method:8,flags:0x808}]){
  assert.equal(await extractDocumentXml(docx(sampleXml,options)),sampleXml);
 }
});
test('archive reader rejects missing parts, duplicate parts, path aliases and malformed or truncated archives',async()=>{
 const types={name:'[Content_Types].xml',data:'types'},main={name:'word/document.xml',data:sampleXml};
 for(const data of [Buffer.from('not zip'),docx().subarray(0,-1),zip([main]),zip([types]),zip([types,main,main]),zip([types,{...main,name:'../word/document.xml'}]),zip([types,types,main])]){
  await assert.rejects(extractDocumentXml(data),/DOCX|ZIP/);
 }
});
test('archive reader rejects encryption, unsupported compression, forged directory size and checksum',async()=>{
 for(const options of [{flags:0x801},{method:99},{crc:123},{size:4_000_001},{size:1}]){
  await assert.rejects(extractDocumentXml(docx(sampleXml,options)),/DOCX|checksum/);
 }
 // Valid compression but local/central mismatch.
 const b=docx();const local=30+Buffer.byteLength('[Content_Types].xml')+Buffer.byteLength('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
 assert.equal(b.readUInt32LE(local),0x04034b50);b.writeUInt32LE(5,local+22);
 await assert.rejects(extractDocumentXml(b),/metadata/);
});
test('archive reader refuses out-of-range offsets and multiple disks',async()=>{
 let b=docx();b.writeUInt16LE(1,b.length-22+4);await assert.rejects(extractDocumentXml(b),/multi-disk/);
 b=docx();const end=b.length-22,cd=b.readUInt32LE(end+16);const second=cd+46+b.readUInt16LE(cd+28);b.writeUInt32LE(0xffffffff,second+42);await assert.rejects(extractDocumentXml(b),/local entry/);
});
test('archive reader refuses expansion beyond declared length and document XML cap',async()=>{
 const xml=wordXml('<w:p><w:r><w:t>'+'A'.repeat(200_000)+'</w:t></w:r></w:p>');
 await assert.rejects(extractDocumentXml(docx(xml,{size:100})),/expands beyond/);
 await assert.rejects(extractDocumentXml(docx(xml,{size:4_000_001})),/safe extraction limit/);
});
test('UTF-8 import retains Unicode and rejects blank, binary, invalid or oversized input',async()=>{
 const good=await readKnowledgeFile(file('Notes.MD',Buffer.from('₱5 — Kumusta!')));
 assert.deepEqual(good,{name:'Notes.MD',text:'₱5 — Kumusta!',kind:'text'});
 for(const [name,bytes,pattern] of [['bad.txt',Buffer.from([0xff]),/UTF-8/],['bad.txt',Buffer.from([0]),/binary/],['blank.txt',Buffer.from('  '),/No readable/],['bad.pdf',Buffer.from('test'),/PDF/],['big.txt',Buffer.alloc(MAX_KNOWLEDGE_BYTES+1),/under 1 MB/]]){
  await assert.rejects(readKnowledgeFile(file(name,bytes)),pattern);
 }
 assert.throws(()=>validateKnowledgeText('€'.repeat(333334)),/1 MB/);
});
test('oversized, unsupported and changed files are rejected before reading or indexing',async()=>{
 for(const fake of [{name:'big.docx',size:MAX_DOCX_BYTES+1},{name:'macro.docm',size:10},{name:'bad\u0000name.txt',size:5}]){
  let reads=0;
  await assert.rejects(readKnowledgeFile({...fake,arrayBuffer:async()=>{reads++;return new ArrayBuffer(0);}}));
  assert.equal(reads,0);
 }
 await assert.rejects(readKnowledgeFile({name:'x.txt',size:4,arrayBuffer:async()=>new ArrayBuffer(3)}),/changed/);
});
