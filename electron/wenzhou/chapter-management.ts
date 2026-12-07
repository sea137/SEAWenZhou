import fs from 'node:fs'
import path from 'node:path'
import {randomUUID} from 'node:crypto'
import type {Book,Chapter,Project,ChapterBatch} from '../../src/wenzhou/types'
const uuid=(id:unknown):id is string=>typeof id==='string'&&/^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i.test(id)
export function planChapterBatch(p:Project,cmd:ChapterBatch){
 if(!Array.isArray(cmd.chapterIds)||!cmd.chapterIds.length||cmd.chapterIds.length>500||new Set(cmd.chapterIds).size!==cmd.chapterIds.length||cmd.chapterIds.some(id=>!uuid(id))||!['move','copy','trash'].includes(cmd.action))throw Error('请选择1至500个有效章节。')
 const selected=p.chapters.filter(c=>cmd.chapterIds.includes(c.id)&&!c.deletedAt);if(selected.length!==cmd.chapterIds.length)throw Error('部分章节已删除，请刷新目录。')
 const next=structuredClone(p),stamp=new Date().toISOString(),changed:Chapter[]=[]
 if(cmd.action==='trash'){for(const c of next.chapters.filter(c=>cmd.chapterIds.includes(c.id))){c.deletedAt=stamp;c.updatedAt=stamp;c.revision++;changed.push(c)}}
 else{
  if(!p.book.volumes.some(v=>v.id===cmd.volumeId&&!v.deletedAt))throw Error('目标分卷不存在。')
  if(cmd.beforeId&&(!p.chapters.some(c=>c.id===cmd.beforeId&&!c.deletedAt&&c.volumeId===cmd.volumeId)||cmd.chapterIds.includes(cmd.beforeId)))throw Error('目标章节无效。')
  const moving=selected.map(c=>cmd.action==='copy'?{...structuredClone(c),id:randomUUID(),title:c.title.slice(0,150)+'（副本）',volumeId:cmd.volumeId!,status:'draft' as const,revision:0,createdAt:stamp,updatedAt:stamp}:{...structuredClone(c),volumeId:cmd.volumeId!,revision:c.revision+1,updatedAt:stamp})
  const order=next.book.chapterIds.filter(id=>cmd.action==='copy'||!cmd.chapterIds.includes(id)),siblings=order.filter(id=>next.chapters.some(c=>c.id===id&&c.volumeId===cmd.volumeId)),volumeIndex=next.book.volumes.findIndex(v=>v.id===cmd.volumeId),following=order.findIndex(id=>{const c=next.chapters.find(c=>c.id===id)!;return next.book.volumes.findIndex(v=>v.id===c.volumeId)>volumeIndex}),at=cmd.beforeId?order.indexOf(cmd.beforeId):siblings.length?order.indexOf(siblings.at(-1)!)+1:following<0?order.length:following
  order.splice(at,0,...moving.map(c=>c.id));next.book.chapterIds=order;changed.push(...moving);const byId=new Map([...next.chapters,...moving].map(c=>[c.id,c]));next.chapters=order.map(id=>byId.get(id)!)
 }
 next.book.updatedAt=stamp;return{project:next,changed}
}
type Write=(file:string,value:unknown)=>void
type Transaction={version:1;book:Book;chapters:Chapter[];operation?:'sync'}
/** Durable intent is replayed before opening an interrupted multi-file chapter operation. */
export function recoverChapterTransaction(folder:string,write:Write,validateBook:(v:Book)=>Book,validateChapter:(v:Chapter,ids:Set<string>)=>Chapter){
 const file=path.join(folder,'chapter-operation.json');if(!fs.existsSync(file))return
 const t=JSON.parse(fs.readFileSync(file,'utf8')) as Transaction,old=JSON.parse(fs.readFileSync(path.join(folder,'book.json'),'utf8')) as Book
 if(t.version!==1||!t.book||t.book.id!==old.id||!Array.isArray(t.chapters)||t.chapters.length>(t.operation==='sync'?6000:500))throw Error('章节整理恢复记录无效，已保留文件。')
 validateBook(t.book);const volumes=new Set(t.book.volumes.map(v=>v.id));for(const c of t.chapters){if(!uuid(c.id)||!t.book.chapterIds.includes(c.id))throw Error('章节恢复身份无效。');validateChapter(c,volumes)}
 for(const c of t.chapters)write(path.join(folder,'chapters',c.id+'.json'),c)
 write(path.join(folder,'book.json'),t.book);fs.unlinkSync(file);if(fs.existsSync(file+'.previous'))fs.unlinkSync(file+'.previous');return true
}
export function writeChapterTransaction(folder:string,book:Book,chapters:Chapter[],write:Write,recover:()=>void,operation?:'sync'){write(path.join(folder,'chapter-operation.json'),{version:1,book,chapters,operation});recover()}
