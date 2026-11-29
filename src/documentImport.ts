// Local-only, bounded preview of explicitly chosen knowledge files.
// No filesystem paths, network, executable content, or document rendering.
export const MAX_KNOWLEDGE_BYTES=1_000_000;
export const MAX_DOCX_BYTES=10_000_000;
const MAX_XML_BYTES=4_000_000, MAX_ENTRIES=1024, MAX_DIRECTORY_BYTES=2_000_000;
const MAX_XML_NODES=150_000, MAX_XML_DEPTH=128;
const W=['http://schemas.openxmlformats.org/wordprocessingml/2006/main','http://purl.oclc.org/ooxml/wordprocessingml/main'];
const enc=new TextEncoder();
const utf8=new TextDecoder('utf-8',{fatal:true});
function need(condition:unknown,message:string):asserts condition{if(!condition)throw new Error(message);}
function decode(bytes:Uint8Array){
 try{return utf8.decode(bytes);}catch{throw new Error('The file contains invalid UTF-8 text.');}
}
export function validateKnowledgeText(text:string){
 need(!text.includes('\0'),'The file contains binary data.');
 need(enc.encode(text).length<=MAX_KNOWLEDGE_BYTES,'Extracted text exceeds the 1 MB knowledge limit.');
 need(text.trim().length>0,'No readable text was found in this file.');
 return text;
}
type ZipEntry={flags:number;method:number;crc:number;compressed:number;size:number;offset:number;name:Uint8Array};
const sameBytes=(a:Uint8Array,b:Uint8Array)=>a.length===b.length&&a.every((n,i)=>n===b[i]);
const crcTable=Array.from({length:256},(_,n)=>{for(let i=0;i<8;i++)n=(n>>>1)^((n&1)?0xedb88320:0);return n>>>0;});
export function crc32(bytes:Uint8Array){
 let c=0xffffffff;for(const b of bytes)c=(c>>>8)^crcTable[(c^b)&255];return (c^0xffffffff)>>>0;
}
/** Accept a bounded, single-disk ZIP; read only exact ASCII document part.
 * No ZIP paths are written to disk. Central/local size, method, flags, CRC,
 * filenames and range are cross-checked. ZIP64 and encrypted parts are refused. */
export async function extractDocumentXml(bytes:Uint8Array):Promise<string>{
 need(bytes.length>=22&&bytes.length<=MAX_DOCX_BYTES,'Choose a DOCX file under 10 MB.');
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 const u16=(at:number)=>view.getUint16(at,true),u32=(at:number)=>view.getUint32(at,true);
 let end=-1;
 for(let p=bytes.length-22;p>=Math.max(0,bytes.length-65557);p--){
  if(u32(p)===0x06054b50&&p+22+u16(p+20)===bytes.length){end=p;break;}
 }
 need(end>=0,'Invalid or unsupported DOCX ZIP directory.');
 const entries=u16(end+10),length=u32(end+12),start=u32(end+16);
 need(u16(end+4)===0&&u16(end+6)===0&&u16(end+8)===entries&&entries>0&&entries<=MAX_ENTRIES&&
  length<=MAX_DIRECTORY_BYTES&&start+length===end,'Unsupported multi-disk, ZIP64 or oversized DOCX directory.');
 let main:ZipEntry|undefined,contentTypes=0,pos=start;
 const target=enc.encode('word/document.xml'),types=enc.encode('[Content_Types].xml');
 for(let i=0;i<entries;i++){
  need(pos+46<=end&&u32(pos)===0x02014b50,'Invalid DOCX ZIP entry.');
  const nameLength=u16(pos+28),extra=u16(pos+30),comment=u16(pos+32),next=pos+46+nameLength+extra+comment;
  need(nameLength>0&&next<=end&&u16(pos+34)===0,'Invalid or unsupported DOCX ZIP entry.');
  const name=bytes.subarray(pos+46,pos+46+nameLength);
  if(sameBytes(name,types))contentTypes++;
  if(sameBytes(name,target)){
   need(!main,'Duplicate DOCX document parts are not supported.');
   main={flags:u16(pos+8),method:u16(pos+10),crc:u32(pos+16),compressed:u32(pos+20),size:u32(pos+24),offset:u32(pos+42),name};
  }
  pos=next;
 }
 need(pos===end&&main&&contentTypes===1,'The ZIP is not a supported Word DOCX document.');
 const m=main;
 need((m.flags&~(0x0006|0x0008|0x0800))===0&&(m.method===0||m.method===8),'Encrypted or unsupported DOCX compression.');
 need(m.size>0&&m.size<=MAX_XML_BYTES&&m.compressed>0&&m.compressed<=MAX_DOCX_BYTES,'DOCX text part exceeds the safe extraction limit.');
 const p=m.offset;
 need(p+30<=start&&u32(p)===0x04034b50&&u16(p+6)===m.flags&&u16(p+8)===m.method,'Invalid DOCX local entry.');
 const nameLen=u16(p+26),extra=u16(p+28),data=p+30+nameLen+extra;
 need(data<=start&&data+m.compressed<=start&&sameBytes(bytes.subarray(p+30,p+30+nameLen),m.name),'Invalid DOCX local entry bounds.');
 const localCrc=u32(p+14),localCompressed=u32(p+18),localSize=u32(p+22);
 if(m.flags&8){
  need((localCrc===0||localCrc===m.crc)&&(localCompressed===0||localCompressed===m.compressed)&&(localSize===0||localSize===m.size),'Conflicting DOCX ZIP metadata.');
  // Data descriptor is required for streamed ZIP entries; accept optional signature.
  let q=data+m.compressed;
  need(q+12<=start,'Missing DOCX data descriptor.');
  if(u32(q)===0x08074b50){q+=4;need(q+12<=start,'Invalid DOCX data descriptor.');}
  need(u32(q)===m.crc&&u32(q+4)===m.compressed&&u32(q+8)===m.size,'Conflicting DOCX data descriptor.');
 }else need(localCrc===m.crc&&localCompressed===m.compressed&&localSize===m.size,'Conflicting DOCX ZIP metadata.');
 const compressed=bytes.subarray(data,data+m.compressed);
 let xml:Uint8Array;
 if(m.method===0){need(m.compressed===m.size,'Invalid uncompressed DOCX part.');xml=compressed;}
 else{
  let stream:ReadableStream<Uint8Array>;
  try{stream=new Blob([compressed.slice()]).stream().pipeThrough(new DecompressionStream('deflate-raw'));}
  catch{throw new Error('This WebView does not support local DOCX decompression. Export a UTF-8 text file instead.');}
  const reader=stream.getReader();
  // Preallocate only the declared bounded size; stop even if forged ZIP metadata
  // underreports the true decompressed length.
  xml=new Uint8Array(m.size);let offset=0;
  try{
   for(;;){
    const {done,value}=await reader.read();if(done)break;
    if(offset+value.length>m.size){await reader.cancel();throw new Error('DOCX expands beyond its declared safe size.');}
    xml.set(value,offset);offset+=value.length;
   }
   need(offset===m.size,'DOCX decompressed size does not match its directory.');
  }finally{reader.releaseLock();}
 }
 need(crc32(xml)===m.crc,'DOCX document part checksum does not match.');
 return decode(xml);
}
/** Intentionally extracts only the main WordprocessingML body, in document
 * order. Never resolves relationships, evaluates fields or attaches XML to DOM. */
export function extractWordText(xml:string):string{
 need(xml.length<=MAX_XML_BYTES&&!/<!DOCTYPE|<!ENTITY/i.test(xml),'Unsupported XML declarations in DOCX.');
 const withoutDeclaration=xml.replace(/^\s*<\?xml\s[^?]*\?>/i,'');
 need(!withoutDeclaration.includes('<?'),'Unsupported XML processing instruction.');
 const doc=new DOMParser().parseFromString(xml,'application/xml');
 const root=doc.documentElement,ns=root.namespaceURI;
 need(root.localName==='document'&&ns&&W.includes(ns)&&!doc.getElementsByTagName('parsererror').length,'Invalid Word document XML.');
 const bodies=Array.from(root.children).filter(e=>e.namespaceURI===ns&&e.localName==='body');
 need(bodies.length===1,'Word document body is missing or invalid.');
 const skip=new Set(['del','moveFrom','drawing','pict','object','txbxContent','instrText','delText','rPr','pPr','tblPr','tcPr','sdtPr','sectPr']);
 const parts:string[]=[];let count=0,outputBytes=0;
 const append=(s:string)=>{outputBytes+=enc.encode(s).length;need(outputBytes<=MAX_KNOWLEDGE_BYTES,'Extracted text exceeds the 1 MB knowledge limit.');parts.push(s);};
 // Direct hidden runs can be omitted. Complex Word style visibility is not
 // evaluated; the editable preview is required before indexing.
 const hidden=(e:Element)=>{
  const props=Array.from(e.children).find(x=>x.namespaceURI===ns&&x.localName==='rPr');
  return !!props&&Array.from(props.children).some(x=>x.namespaceURI===ns&&['vanish','webHidden'].includes(x.localName)&&!['0','false','off'].includes(x.getAttributeNS(ns,'val')??''));
 };
 const walk=(e:Element,depth:number,inParagraph:boolean)=>{
  need(++count<=MAX_XML_NODES&&depth<=MAX_XML_DEPTH,'Word document structure exceeds the safe extraction limit.');
  if(e.namespaceURI!==ns||skip.has(e.localName)||(e.localName==='r'&&hidden(e)))return;
  if(e.localName==='p'){for(const child of e.children)walk(child,depth+1,true);append('\n');return;}
  if(inParagraph&&e.localName==='t'){need(!e.children.length,'Malformed Word text element.');append(e.textContent??'');return;}
  if(inParagraph&&e.localName==='tab'){append('\t');return;}
  if(inParagraph&&['br','cr'].includes(e.localName)){append('\n');return;}
  for(const child of e.children)walk(child,depth+1,inParagraph);
 };
 walk(bodies[0],0,false);
 return validateKnowledgeText(parts.join('').replace(/\n+$/,''));
}
export async function readKnowledgeFile(file:Pick<File,'name'|'size'|'arrayBuffer'>){
 const ext=/\.([^.]+)$/.exec(file.name.toLowerCase())?.[1];
 need(ext&&['txt','md','csv','json','docx'].includes(ext),'Choose a UTF-8 text file or a Word DOCX file. PDF and legacy DOC are not supported.');
 const limit=ext==='docx'?MAX_DOCX_BYTES:MAX_KNOWLEDGE_BYTES;
 need(file.size>0&&file.size<=limit,ext==='docx'?'Choose a DOCX file under 10 MB.':'Choose a text file under 1 MB.');
 need(!/[\x00-\x1f\x7f]/.test(file.name)&&enc.encode(file.name).length<=300,'The source filename exceeds the supported name limit.');
 const bytes=new Uint8Array(await file.arrayBuffer());
 need(bytes.length===file.size,'File changed while reading; choose it again.');
 const text=ext==='docx'?extractWordText(await extractDocumentXml(bytes)):validateKnowledgeText(decode(bytes));
 return {name:file.name,text,kind:ext==='docx'?'docx':'text'} as const;
}
