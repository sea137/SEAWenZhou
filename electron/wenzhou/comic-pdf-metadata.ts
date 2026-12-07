import{Worker}from'node:worker_threads'
import fs from'node:fs'
import path from'node:path'
import{PDFDocument,ParseSpeeds}from'pdf-lib'
type Size={width:number;height:number}
let worker:Worker|undefined,serial=0
const pending=new Map<number,{resolve:(v:Size[])=>void;reject:(e:Error)=>void}>()
export async function comicPdfSizes(data:Buffer):Promise<Size[]>{
 const file=typeof __dirname==='string'?path.join(__dirname,'comic-pdf-worker.cjs'):''
 if(!process.versions.electron||!file||!fs.existsSync(file)){const doc=await PDFDocument.load(data,{updateMetadata:false,parseSpeed:ParseSpeeds.Fastest});if(doc.isEncrypted)throw Error('PDF已加密');return doc.getPages().map(p=>p.getSize())}
 if(!worker){worker=new Worker(file,{resourceLimits:{maxOldGenerationSizeMb:512}});worker.on('message',m=>{const job=pending.get(m.id);if(!job)return;pending.delete(m.id);if(m.error)job.reject(Error(m.error));else job.resolve(m.sizes);if(!pending.size)worker?.unref()});worker.on('error',()=>{for(const job of pending.values())job.reject(Error('PDF解析失败，请重试或单独导入该册。'));pending.clear();worker=undefined});worker.unref()}
 const active=worker,id=++serial,bytes=Uint8Array.from(data);active.ref();return new Promise((resolve,reject)=>{pending.set(id,{resolve,reject});active.postMessage({id,data:bytes},[bytes.buffer])})
}
