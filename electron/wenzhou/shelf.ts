import fs from 'node:fs'
import path from 'node:path'
import {randomUUID} from 'node:crypto'
import type {BookShelf,ShelfCommand,ShelfGroup} from '../../src/wenzhou/shelf-model'
const id=(v:unknown)=>typeof v==='string'&&/^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(v)
function name(v:unknown,max=40):string{if(typeof v!=='string'||!v.trim()||v.trim().length>max)throw Error('名称不能为空且不能超过'+max+'字。');return v.trim()}
export function validateBookShelf(s:BookShelf){if(!s||!Array.isArray(s.groups)||s.groups.length>100||!Array.isArray(s.tags)||s.tags.length>50||typeof s.form!=='string'||s.form.length>40||s.usage!==undefined&&!['creation','reading','unclassified'].includes(s.usage))throw Error('书架分类格式无效。');s.groups.forEach(g=>{if(!g||!id(g.id))throw Error('分组身份无效。');name(g.name)});s.tags.forEach(t=>name(t,80));if(new Set(s.groups.map(g=>g.id)).size!==s.groups.length||new Set(s.tags).size!==s.tags.length)throw Error('分组或标签重复。')}
/** Catalog names can change without rewriting every manuscript; books retain portable group snapshots. */
export function shelfCatalog(profile:string,refs:BookShelf[],write:(file:string,value:unknown)=>void,command?:ShelfCommand):ShelfGroup[]{
 const file=path.join(profile,'shelf-groups.json');let groups:ShelfGroup[]=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):[]
 if(!Array.isArray(groups)||groups.length>500)throw Error('书架分组记录无效。')
 for(const g of groups){if(!g||!id(g.id)||typeof g.name!=='string'||!g.name.trim()||g.name.length>40||g.deletedAt!==undefined&&typeof g.deletedAt!=='string')throw Error('分组记录损坏。')}
 if(new Set(groups.map(g=>g.id)).size!==groups.length)throw Error('分组身份重复。')
 for(const shelf of refs)for(const g of shelf.groups)if(!groups.some(x=>x.id===g.id)){if(!id(g.id))throw Error('分组身份无效。');groups.push({id:g.id,name:name(g.name)})}
 if(command){
  if(command.kind==='add'){const label=name(command.name);if(groups.some(g=>!g.deletedAt&&g.name===label))throw Error('已有同名分组。');if(groups.filter(g=>!g.deletedAt).length>=100)throw Error('最多建立100个分组。');groups.push({id:randomUUID(),name:label})}
  else{const g=groups.find(g=>g.id===command.id);if(!g)throw Error('分组不存在。');if(command.kind==='rename'){const label=name(command.name);if(groups.some(x=>x.id!==g.id&&!x.deletedAt&&x.name===label))throw Error('已有同名分组。');g.name=label}else if(command.kind==='remove')g.deletedAt=new Date().toISOString();else if(command.kind==='restore'){if(groups.some(x=>x.id!==g.id&&!x.deletedAt&&x.name===g.name))throw Error('已有同名分组，请先改名。');delete g.deletedAt}else throw Error('分组操作无效。')}
  if(groups.length>500)throw Error('分组记录已达上限。');write(file,groups)
 }
 return groups
}
