import {Unzip,UnzipInflate} from 'fflate';
import {MAX_KNOWLEDGE_BYTES,decodeKnowledgeText} from './knowledge-import.ts';
export const MAX_DOCX_BYTES=5_000_000;
const MAX_XML_BYTES=2_000_000;
const PART='word/document.xml';
// Only extract the main document part; never write archive paths to disk.
export function extractDocxXml(bytes:Uint8Array):Uint8Array {
 if(bytes.length>MAX_DOCX_BYTES)throw new Error('DOCX exceeds 5 MB');
 let found=false,finished=false,count=0,size=0;
 const chunks:Uint8Array[]=[];
 const unzip=new Unzip(file=>{
  if(++count>2048)throw new Error('DOCX contains too many entries');
  if(file.name!==PART)return;
  if(found)throw new Error('Duplicate document part');
  found=true;
  if((file.originalSize??0)>MAX_XML_BYTES)throw new Error('DOCX document text exceeds extraction limit');
  file.ondata=(err,data,final)=>{
   if(err)throw new Error('Invalid DOCX compression');
   size+=data.length;
   if(size>MAX_XML_BYTES)throw new Error('DOCX document text exceeds extraction limit');
   chunks.push(data.slice());finished=final;
  };
  file.start();
 });
 unzip.register(UnzipInflate);
 for(let offset=0;offset<bytes.length;offset+=1024)
  unzip.push(bytes.subarray(offset,offset+1024),offset+1024>=bytes.length);
 if(!found||!finished)throw new Error('No complete DOCX document part found');
 const xml=new Uint8Array(size);let offset=0;
 for(const chunk of chunks){xml.set(chunk,offset);offset+=chunk.length;}
 return xml;
}
export function decodeDocx(bytes:Uint8Array):string {
 const xml=new TextDecoder('utf-8',{fatal:true}).decode(extractDocxXml(bytes));
 if(/<!DOCTYPE|<!ENTITY/i.test(xml))throw new Error('Unsupported DOCX XML declarations');
 const doc=new DOMParser().parseFromString(xml,'application/xml');
 const ns='http://schemas.openxmlformats.org/wordprocessingml/2006/main';
 if(doc.getElementsByTagName('parsererror').length||doc.documentElement.localName!=='document'||doc.documentElement.namespaceURI!==ns)
  throw new Error('Invalid or unsupported DOCX document XML');
 const body=doc.getElementsByTagNameNS(ns,'body')[0];
 if(!body)throw new Error('DOCX document body missing');
 const paragraphs=Array.from(body.getElementsByTagNameNS(ns,'p')).map(p=>
  Array.from(p.getElementsByTagNameNS(ns,'t')).map(t=>t.textContent??'').join('')
 );
 const text=paragraphs.join('\n');
 const encoded=new TextEncoder().encode(text);
 if(encoded.length>MAX_KNOWLEDGE_BYTES)throw new Error('Decoded text exceeds 1 MB');
 return decodeKnowledgeText(encoded);
}
