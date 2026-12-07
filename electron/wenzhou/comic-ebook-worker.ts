import {parentPort} from 'node:worker_threads'
import {scanComicEbook} from './comic-ebook'
parentPort!.on('message',async({file,container})=>{try{parentPort!.postMessage({pages:await scanComicEbook(file,container)})}catch(e){parentPort!.postMessage({error:e instanceof Error?e.message:'电子漫画解析失败。'})}})
