import test from 'node:test';
import assert from 'node:assert/strict';
import {zipSync,strToU8} from 'fflate';
import {extractDocxXml,MAX_DOCX_BYTES} from '../src/docx-import.ts';
test('extracts only the main document part',()=>{
 const xml=strToU8('<document>hello</document>');
 assert.deepEqual(extractDocxXml(zipSync({'word/document.xml':xml,'word/media/image.png':new Uint8Array(100)})),xml);
});
test('rejects missing part, bad archive and expansion limit',()=>{
 assert.throws(()=>extractDocxXml(zipSync({'other.xml':strToU8('other')})));
 assert.throws(()=>extractDocxXml(new Uint8Array([1,2,3])));
 assert.throws(()=>extractDocxXml(new Uint8Array(MAX_DOCX_BYTES+1)));
 assert.throws(()=>extractDocxXml(zipSync({'word/document.xml':new Uint8Array(2_000_001)})),/limit/);
});
