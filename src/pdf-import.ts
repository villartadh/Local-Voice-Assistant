/// <reference types="vite/client" />
import {getDocument,PDFWorker} from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {decodeKnowledgeText,MAX_KNOWLEDGE_BYTES} from './knowledge-import';
export const MAX_PDF_BYTES=5_000_000;
const MAX_PAGES=100;
export async function decodePdf(bytes:Uint8Array):Promise<string>{
 if(bytes.length>MAX_PDF_BYTES)throw new Error('PDF exceeds 5 MB');
 if(new TextDecoder().decode(bytes.subarray(0,5))!=='%PDF-')throw new Error('Invalid PDF header');
 // Explicit dedicated worker: never fall back to parsing untrusted PDFs on the UI thread.
 const port=new Worker(workerUrl,{type:'module'});
 const worker=PDFWorker.create({port});
 const task=getDocument({data:bytes,worker,enableXfa:false,useWasm:false,useWorkerFetch:false,
  disableFontFace:true,useSystemFonts:false,stopAtErrors:true,disableRange:true,disableStream:true,disableAutoFetch:true});
 let timer:ReturnType<typeof setTimeout>|undefined;
 const deadline=new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error('PDF extraction timed out')),15_000);});
 const extract=async()=>{
  const pdf=await task.promise;
  if(pdf.numPages>MAX_PAGES)throw new Error('PDF exceeds 100 pages');
  let size=0;const pages:string[]=[];
  for(let i=1;i<=pdf.numPages;i++){
   const page=await pdf.getPage(i);const content=await page.getTextContent();
   const line=content.items.map(item=>'str' in item?item.str+(item.hasEOL?'\n':' '):'').join('').trim();
   size+=new TextEncoder().encode(line).length+1;
   if(size>MAX_KNOWLEDGE_BYTES)throw new Error('Decoded PDF text exceeds 1 MB');
   pages.push(line);page.cleanup();
  }
  return decodeKnowledgeText(new TextEncoder().encode(pages.join('\n')));
 };
 try{return await Promise.race([extract(),deadline]);}
 finally{if(timer)clearTimeout(timer);void task.destroy().catch(()=>{});worker.destroy();port.terminate();}
}
