import{parentPort}from'node:worker_threads'
import{PDFDocument,ParseSpeeds}from'pdf-lib'
parentPort!.on('message',async({id,data}:{id:number;data:Uint8Array})=>{try{const doc=await PDFDocument.load(data,{updateMetadata:false,parseSpeed:ParseSpeeds.Fastest});if(doc.isEncrypted)throw Error('PDF已加密');parentPort!.postMessage({id,sizes:doc.getPages().map(p=>p.getSize())})}catch{parentPort!.postMessage({id,error:'无法解析PDF，请确认文件完整且未加密。'})}})
