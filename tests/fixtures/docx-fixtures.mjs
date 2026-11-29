// Synthetic OPC fixtures only; no real documents, URLs or user information.
import {deflateRawSync,crc32} from 'node:zlib';
export const WORD_NS='http://schemas.openxmlformats.org/wordprocessingml/2006/main';
export const wordXml=body=>'<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="'+WORD_NS+'" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>'+body+'</w:body></w:document>';
export const sampleXml=wordXml(
 '<w:p><w:r><w:t>Printing &amp; paper</w:t><w:tab/><w:t>₱5</w:t></w:r></w:p>'+
 '<w:p><w:r><w:t>Filipino: Kumusta!</w:t><w:br/><w:t>Cebuano: Maayong buntag.</w:t></w:r></w:p>'+
 '<w:tbl><w:tr><w:tc><w:p><w:r><w:t>A4</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Letter</w:t></w:r></w:p></w:tc></w:tr></w:tbl>'+
 '<w:p><w:del><w:r><w:delText>DELETED</w:delText></w:r></w:del>'+
 '<w:r><w:rPr><w:vanish/></w:rPr><w:t>HIDDEN</w:t></w:r>'+
 '<w:r><w:instrText>FIELD INSTRUCTION</w:instrText></w:r>'+
 '<w:hyperlink r:id="rId1"><w:r><w:t>Visible link label</w:t></w:r></w:hyperlink></w:p>'
);
export const sampleText='Printing & paper\t₱5\nFilipino: Kumusta!\nCebuano: Maayong buntag.\nA4\nLetter\nVisible link label';
const contentTypes='<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>';
export function zip(entries){
 const locals=[],central=[];let offset=0;
 for(const e of entries){
  const name=Buffer.from(e.name),raw=Buffer.from(e.data),method=e.method??8,flags=e.flags??0x800;
  const compressed=method===8?deflateRawSync(raw):raw;
  const crc=e.crc??crc32(raw),declaredSize=e.size??raw.length;
  const local=Buffer.alloc(30);local.writeUInt32LE(0x04034b50);local.writeUInt16LE(20,4);local.writeUInt16LE(flags,6);local.writeUInt16LE(method,8);
  if(!(flags&8)){local.writeUInt32LE(crc,14);local.writeUInt32LE(compressed.length,18);local.writeUInt32LE(declaredSize,22);}
  local.writeUInt16LE(name.length,26);
  const descriptor=flags&8?Buffer.alloc(16):Buffer.alloc(0);
  if(descriptor.length){descriptor.writeUInt32LE(0x08074b50);descriptor.writeUInt32LE(crc,4);descriptor.writeUInt32LE(compressed.length,8);descriptor.writeUInt32LE(declaredSize,12);}
  const h=Buffer.alloc(46);h.writeUInt32LE(0x02014b50);h.writeUInt16LE(20,4);h.writeUInt16LE(20,6);h.writeUInt16LE(flags,8);h.writeUInt16LE(method,10);h.writeUInt32LE(crc,16);h.writeUInt32LE(compressed.length,20);h.writeUInt32LE(declaredSize,24);h.writeUInt16LE(name.length,28);h.writeUInt32LE(offset,42);
  locals.push(local,name,compressed,descriptor);central.push(h,name);offset+=local.length+name.length+compressed.length+descriptor.length;
 }
 const cd=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);end.writeUInt32LE(cd.length,12);end.writeUInt32LE(offset,16);
 return Buffer.concat([...locals,cd,end]);
}
export function docx(xml=sampleXml,options={}){
 return zip([{name:'[Content_Types].xml',data:contentTypes,method:0},
  {name:'word/document.xml',data:xml,...options},
  {name:'word/header1.xml',data:'DO NOT IMPORT HEADER'},
  {name:'word/_rels/document.xml.rels',data:'<Relationships><Relationship Id="rId1" TargetMode="External" Target="https://example.invalid/never-contact"/></Relationships>'}]);
}
