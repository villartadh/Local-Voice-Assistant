// Decode only explicitly supported text encodings; never guess binary formats.
export const MAX_KNOWLEDGE_BYTES=1_000_000;
export function decodeKnowledgeText(bytes:Uint8Array):string {
 if(bytes.byteLength>MAX_KNOWLEDGE_BYTES)throw new Error('File exceeds 1 MB');
 const encoding=bytes[0]===0xff&&bytes[1]===0xfe?'utf-16le':
  bytes[0]===0xfe&&bytes[1]===0xff?'utf-16be':'utf-8';
 let text:string;
 try{ text=new TextDecoder(encoding,{fatal:true}).decode(bytes); }
 catch{throw new Error('Choose valid UTF-8 or BOM-marked UTF-16 text.');}
 if(text.includes('\0')||/[\x01-\x08\x0b\x0c\x0e-\x1f]/.test(text))throw new Error('File contains binary or unsupported control data.');
 if(new TextEncoder().encode(text).byteLength>MAX_KNOWLEDGE_BYTES)throw new Error('Decoded text exceeds 1 MB');
 if(!text.trim())throw new Error('File contains no readable text.');
 return text;
}
