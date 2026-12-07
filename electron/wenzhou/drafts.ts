import fs from 'node:fs'
import path from 'node:path'
import {atomicJson} from './storage'
import type {ChapterInput,Project,RecoveryDraft} from '../../src/wenzhou/types'
const id=(s:string)=>{if(!/^[a-f\d-]{36}$/i.test(s))throw Error('恢复草稿身份无效。');return s}
const same=(a:ChapterInput,b:ChapterInput)=>['id','volumeId','title','body','notes','status'].every(k=>k==='title'?(a.title.trim()||'未命名')===(b.title.trim()||'未命名'):a[k as keyof ChapterInput]===b[k as keyof ChapterInput])
function validate(input:ChapterInput,revision:number){if(!input)throw Error('恢复草稿内容无效。');id(input.id);id(input.volumeId);if(typeof input.body!=='string'||input.body.length>10_000_000||typeof input.notes!=='string'||input.notes.length>100000||typeof input.title!=='string'||input.title.length>160||!['draft','final'].includes(input.status)||!Number.isSafeInteger(revision)||revision<0)throw Error('恢复草稿内容无效，请保留文件。')}
export class DraftStore{
 constructor(private root:string){}
 private file(bookId:string,chapterId:string){return path.join(this.root,id(bookId),id(chapterId)+'.json')}
 save(bookId:string,input:ChapterInput,revision:number){validate(input,revision);atomicJson(this.file(bookId,input.id),{bookId,input,revision,savedAt:new Date().toISOString()})}
 list(project:Project):RecoveryDraft[]{const folder=path.join(this.root,id(project.book.id));if(!fs.existsSync(folder))return[];const result:RecoveryDraft[]=[];for(const name of fs.readdirSync(folder).filter(n=>/^[a-f\d-]{36}\.json$/i.test(n))){const file=path.join(folder,name);if(fs.statSync(file).size>40*1024*1024)throw Error('恢复草稿超过上限，请保留文件。');const draft=JSON.parse(fs.readFileSync(file,'utf8')) as RecoveryDraft,c=project.chapters.find(c=>c.id===draft.input?.id&&!c.deletedAt);validate(draft.input,draft.revision);if(draft.bookId!==project.book.id||!c||draft.input.id+'.json'!==name||!project.book.volumes.some(v=>v.id===draft.input.volumeId))continue;if(same(c,draft.input))this.acknowledge(project.book.id,draft.input);else result.push(draft)}return result}
 acknowledge(bookId:string,input:ChapterInput){const file=this.file(bookId,input.id);if(!fs.existsSync(file))return;const value=JSON.parse(fs.readFileSync(file,'utf8')) as RecoveryDraft;if(!same(value.input,input))return;for(const name of [file,file+'.previous'])if(fs.existsSync(name))fs.unlinkSync(name)}
}
