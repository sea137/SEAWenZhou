import {Worker} from 'node:worker_threads'
import path from 'node:path'
import fs from 'node:fs'
import {scanComicEbook} from './comic-ebook'
import type {ComicPage} from '../../src/wenzhou/comic-model'
export function comicEbookPages(file:string,container:string):Promise<ComicPage[]>{
 const workerFile=typeof __dirname==='string'?path.join(__dirname,'comic-ebook-worker.cjs'):''
 if(!process.versions.electron||!fs.existsSync(workerFile))return scanComicEbook(file,container)
 return new Promise((resolve,reject)=>{const worker=new Worker(workerFile,{resourceLimits:{maxOldGenerationSizeMb:256}}),timer=setTimeout(()=>finish(Error('电子漫画识别超时，请单独导入该册。')),120000);let settled=false;function finish(error?:Error,pages?:ComicPage[]){if(settled)return;settled=true;clearTimeout(timer);void worker.terminate();if(error)reject(error);else resolve(pages!)}worker.once('message',m=>finish(m.error?Error(m.error):undefined,m.pages));worker.once('error',()=>finish(Error('电子漫画解析失败，请检查文件。')));worker.once('exit',code=>{if(!settled)finish(Error('电子漫画识别中断（'+code+'）。'))});worker.postMessage({file,container})})
}
