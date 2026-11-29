import test from 'node:test';
import assert from 'node:assert/strict';
import {sourceChunkPage,splitKnowledgeChunks,SOURCE_PAGE_SIZE} from '../src/contracts.ts';

const source={name:'Private synthetic notes',revision:3,chunks:10,model:'nomic',model_digest:'',dimensions:0,indexed_bytes:20};
const page={source:source.name,revision:3,offset:8,total:10,chunks:[{chunk:9,text:'Kumusta?',embedding:[1,2]},{chunk:10,text:'Maayong buntag 🦜'}],vector:'never'};
test('source inspection projects only exact paged text and matching revision',()=>{
 assert.deepEqual(sourceChunkPage(page,source,8),{source:source.name,revision:3,offset:8,total:10,chunks:[{chunk:9,text:'Kumusta?'},{chunk:10,text:'Maayong buntag 🦜'}]});
 for(const altered of [{...page,source:'Other'},{...page,revision:4},{...page,offset:0},{...page,total:9},{...page,chunks:page.chunks.slice(0,1)},{...page,chunks:[...page.chunks].reverse()}]){
  assert.equal(sourceChunkPage(altered,source,8),null);
 }
 for(const offset of [0,1,-8,16,2048,1.5])assert.equal(sourceChunkPage(page,source,offset),null);
});
test('source inspection refuses malformed or oversized chunk payloads',()=>{
 for(const text of ['', ' ', 'a\0b','a'.repeat(513),'🦜'.repeat(513),null,23]){
  assert.equal(sourceChunkPage({...page,chunks:[{chunk:9,text},page.chunks[1]]},source,8),null);
 }
 assert.ok(sourceChunkPage({...page,chunks:[{chunk:9,text:'🦜'.repeat(512)},page.chunks[1]]},source,8));
 assert.equal(sourceChunkPage(null,source,8),null);
 assert.equal(sourceChunkPage(page,{...source,chunks:2049},8),null);
});
test('synthetic chunks preserve Unicode, 64-character overlap and sentence boundary',()=>{
 const raw='🦜'.repeat(400)+'.'+'é'.repeat(500);
 const chunks=splitKnowledgeChunks(raw);
 assert.equal(Array.from(chunks[0]).length,401);
 assert.equal(chunks[0].endsWith('.'),true);
 assert.equal(chunks[1].startsWith(Array.from(chunks[0]).slice(-64).join('')),true);
 assert.ok(chunks.every(c=>Array.from(c).length<=512));
 assert.deepEqual(splitKnowledgeChunks('  '),[]);
 assert.equal(SOURCE_PAGE_SIZE,8);
});
