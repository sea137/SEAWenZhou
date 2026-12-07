import fs from 'node:fs'
import path from 'node:path'
import {atomicJson} from './storage'
import type {ActivityCommand,ActivityIndex,BookActivity,WritingPosition} from '../../src/wenzhou/activity-model'
const id=(s:unknown)=>typeof s==='string'&&/^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(s)
function position(p:WritingPosition){if(!p||!id(p.chapterId)||[p.anchor,p.head,p.viewFrom].some(n=>!Number.isSafeInteger(n)||n<0||n>10_000_000)||!Number.isFinite(p.viewOffset)||Math.abs(p.viewOffset)>10000)throw Error('写作位置无效。')}
export class ActivityStore{
 readonly file:string
 constructor(profile:string){this.file=path.join(profile,'workspace-activity.json')}
 list():ActivityIndex{if(!fs.existsSync(this.file))return{};if(fs.statSync(this.file).size>5_000_000)throw Error('使用记录过大。');const value:ActivityIndex=JSON.parse(fs.readFileSync(this.file,'utf8'));if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length>10000)throw Error('使用记录无效。');for(const[book,a]of Object.entries(value)){if(!id(book)||!a||!['read','write'].includes(a.mode)||typeof a.lastUsedAt!=='string'||!Number.isFinite(Date.parse(a.lastUsedAt)))throw Error('使用记录无效。');if(a.writing)position(a.writing)}return value}
 state(bookId:string,command:ActivityCommand):BookActivity{if(!id(bookId))throw Error('作品身份无效。');const all=this.list(),previous=all[bookId];let value:BookActivity;if(command?.kind==='open'){if(!['read','write'].includes(command.mode))throw Error('打开模式无效。');value={...previous,mode:command.mode,lastUsedAt:new Date().toISOString()}}else if(command?.kind==='writing'){position(command.position);value={...previous,mode:previous?.mode||'write',lastUsedAt:previous?.lastUsedAt||new Date().toISOString(),writing:{...command.position}}}else throw Error('使用记录操作无效。');all[bookId]=value;if(Object.keys(all).length>10000)throw Error('使用记录已达上限。');atomicJson(this.file,all);return value}
}
