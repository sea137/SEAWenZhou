import fs from 'node:fs'
import path from 'node:path'
import {atomicJson} from './storage'
import type {ComicRecord} from '../../src/wenzhou/comic-model'
type State=Pick<ComicRecord,'reading'|'updatedAt'> & {id:string;version:1}
export function fileStamp(file:string){try{const s=fs.statSync(file);return `${s.mtimeMs}:${s.ctimeMs}:${s.size}`}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return '';throw e}}
/** Page indexes remain immutable during reading. Only this small sidecar changes. */
export class ComicReadingStore {
 private cache=new Map<string,{stamp:string;state:State}>()
 constructor(private folder:string){}
 private file(id:string){if(!/^[a-f\d-]{36}$/i.test(id))throw Error('漫画身份无效。');return path.join(this.folder,id+'.json')}
 merge(book:ComicRecord):ComicRecord{const file=this.file(book.id),stamp=fileStamp(file);if(!stamp){this.cache.delete(book.id);return book}let item=this.cache.get(book.id);if(item?.stamp!==stamp){const state=JSON.parse(fs.readFileSync(file,'utf8')) as State;if(state.version!==1||state.id!==book.id||!state.reading||!book.pages.some(p=>p.id===state.reading.pageId)||!Number.isFinite(state.reading.ratio)||state.reading.ratio<0||state.reading.ratio>1||!Array.isArray(state.reading.bookmarks))throw Error('漫画阅读记录损坏，请保留文件并从备份恢复。');item={stamp,state};this.cache.set(book.id,item)}return{...book,reading:item!.state.reading,updatedAt:book.updatedAt>item!.state.updatedAt?book.updatedAt:item!.state.updatedAt}}
 save(book:ComicRecord){const file=this.file(book.id),state:State={version:1,id:book.id,reading:book.reading,updatedAt:book.updatedAt};atomicJson(file,state);this.cache.set(book.id,{stamp:fileStamp(file),state})}
}
